import { describe, expect, test } from "bun:test";
import type { LinksStorage } from "./links.js";
import { addLink } from "./links.js";
import {
  OUTLINE_TOOL_DEFINITIONS,
  OutlineToolError,
  callOutlineTool,
  type OutlineToolDeps,
} from "./mcp-tools.js";
import type { OutlineClient } from "./outline-client.js";

function fakeStorage(
  initial: Record<string, unknown> = {},
): LinksStorage & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    async get<T>(key: string) {
      return data.get(key) as T | undefined;
    },
    async set(key: string, value: unknown) {
      data.set(key, value);
    },
    async delete(key: string) {
      data.delete(key);
    },
    async list() {
      return [];
    },
  };
}

function fakeClient(): OutlineClient {
  return {
    async search(query: string) {
      return [
        {
          id: "doc-1",
          title: "Hiring",
          url: "https://wiki.example.com/doc/hiring-1",
          snippet: `hit:${query}`,
        },
      ];
    },
    async info(id: string) {
      return {
        id,
        title: "Hiring",
        url: "https://wiki.example.com/doc/hiring-1",
        text: "# Hiring\n\nBody",
      };
    },
    async create(input: { title: string }) {
      return {
        id: "doc-new",
        title: input.title,
        url: "https://wiki.example.com/doc/new-1",
      };
    },
    async listCollections() {
      return [{ id: "col-1", name: "Engineering" }];
    },
  } as OutlineClient;
}

function deps(storage: LinksStorage): OutlineToolDeps {
  return {
    storage,
    getClient: async () => ({
      client: fakeClient(),
      defaultCollectionId: "col-9",
    }),
    projectId: "p1",
    taskId: "t1",
  };
}

const doc = {
  id: "doc-1",
  title: "Hiring",
  url: "https://wiki.example.com/doc/hiring-1",
};

describe("OUTLINE_TOOL_DEFINITIONS", () => {
  test("advertises link/search/preview/create tools", () => {
    const names = OUTLINE_TOOL_DEFINITIONS.map((tool) => tool.name);
    expect(names).toEqual([
      "list_links",
      "attach_link",
      "detach_link",
      "search_docs",
      "list_collections",
      "preview_doc",
      "create_doc",
    ]);
    for (const tool of OUTLINE_TOOL_DEFINITIONS) {
      expect(tool.inputSchema.type).toBe("object");
    }
  });
});

describe("callOutlineTool", () => {
  test("attach/list/detach round-trips through storage", async () => {
    const storage = fakeStorage();
    expect(await callOutlineTool("list_links", {}, deps(storage))).toEqual({
      links: [],
    });
    expect(await callOutlineTool("attach_link", doc, deps(storage))).toEqual({
      links: [doc],
    });
    expect(
      await callOutlineTool("detach_link", { docId: "doc-1" }, deps(storage)),
    ).toEqual({ links: [] });
  });

  test("search_docs and list_collections delegate to the client", async () => {
    const storage = fakeStorage();
    const search = await callOutlineTool(
      "search_docs",
      { query: "hiring" },
      deps(storage),
    );
    expect(search.results).toMatchObject([{ snippet: "hit:hiring" }]);
    expect(
      await callOutlineTool("list_collections", {}, deps(storage)),
    ).toEqual({ collections: [{ id: "col-1", name: "Engineering" }] });
  });

  test("preview_doc requires a linked doc, returns truncated flag", async () => {
    const storage = fakeStorage();
    const missing = await callOutlineTool(
      "preview_doc",
      { docId: "doc-1" },
      deps(storage),
    ).catch((caught: unknown) => caught);
    expect(missing).toBeInstanceOf(OutlineToolError);
    expect((missing as OutlineToolError).status).toBe(404);

    await addLink(storage, "p1", "t1", doc);
    const preview = await callOutlineTool(
      "preview_doc",
      { docId: "doc-1" },
      deps(storage),
    );
    expect(preview).toMatchObject({ id: "doc-1", truncated: false });
    expect(String(preview.text)).toContain("# Hiring");
  });

  test("create_doc creates via client and links it", async () => {
    const storage = fakeStorage();
    const result = await callOutlineTool(
      "create_doc",
      { title: "From task", text: "hello" },
      deps(storage),
    );
    expect(result.doc).toMatchObject({ id: "doc-new", title: "From task" });
    expect(result.links).toMatchObject([{ id: "doc-new" }]);
  });

  test("unknown tool and invalid args are OutlineToolError 400", async () => {
    const storage = fakeStorage();
    const unknown = await callOutlineTool("nope", {}, deps(storage)).catch(
      (caught: unknown) => caught,
    );
    expect(unknown).toBeInstanceOf(OutlineToolError);

    const invalid = await callOutlineTool(
      "attach_link",
      { id: "x" },
      deps(storage),
    ).catch((caught: unknown) => caught);
    expect(invalid).toBeInstanceOf(OutlineToolError);
    expect((invalid as OutlineToolError).status).toBe(400);
  });
});
