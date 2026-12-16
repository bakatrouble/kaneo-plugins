import { z } from "zod";
import { addLink, getLinks, removeLink, type LinksStorage } from "./links.js";
import type { OutlineClient } from "./outline-client.js";
import {
  createDocumentBodySchema,
  linkedDocSchema,
  searchBodySchema,
} from "./schemas.js";

export const PREVIEW_MAX_CHARS = 20_000;

export type AdvertisedTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export class OutlineToolError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "OutlineToolError";
    this.status = status;
  }
}

export type OutlineToolDeps = {
  storage: LinksStorage;
  getClient: () => Promise<{
    client: OutlineClient;
    defaultCollectionId?: string;
  }>;
  projectId: string;
  taskId: string;
};

const objectSchema = (
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> => ({
  type: "object",
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: false,
});

const stringProp = { type: "string" };

export const OUTLINE_TOOL_DEFINITIONS: AdvertisedTool[] = [
  {
    name: "list_links",
    description: "List Outline documents linked to this task.",
    inputSchema: objectSchema({}),
  },
  {
    name: "attach_link",
    description: "Link an Outline document to this task by id, title and url.",
    inputSchema: objectSchema(
      { id: stringProp, title: stringProp, url: stringProp },
      ["id", "title", "url"],
    ),
  },
  {
    name: "detach_link",
    description: "Remove a linked Outline document from this task.",
    inputSchema: objectSchema({ docId: stringProp }, ["docId"]),
  },
  {
    name: "search_docs",
    description: "Search the Outline wiki (returns titles, urls, snippets).",
    inputSchema: objectSchema({ query: stringProp }, ["query"]),
  },
  {
    name: "list_collections",
    description: "List Outline collections (for create_doc collectionId).",
    inputSchema: objectSchema({}),
  },
  {
    name: "preview_doc",
    description:
      "Preview a linked document's markdown text (truncated at 20,000 chars). The doc must already be linked to this task.",
    inputSchema: objectSchema({ docId: stringProp }, ["docId"]),
  },
  {
    name: "create_doc",
    description:
      "Create a new Outline document and link it to this task. Publishes only when a collection is given (argument or workspace default), otherwise creates a draft.",
    inputSchema: objectSchema(
      {
        title: stringProp,
        text: stringProp,
        collectionId: stringProp,
        publish: { type: "boolean" },
      },
      ["title"],
    ),
  },
];

function parseToolArgs<T>(schema: z.ZodType<T>, args: unknown): T {
  const parsed = schema.safeParse(args ?? {});
  if (!parsed.success) {
    throw new OutlineToolError(
      `Invalid tool arguments: ${z.prettifyError(parsed.error)}`,
      400,
    );
  }
  return parsed.data;
}

const detachArgs = z.object({ docId: z.string().trim().min(1) });
const previewArgs = z.object({ docId: z.string().trim().min(1) });

export async function callOutlineTool(
  name: string,
  args: unknown,
  deps: OutlineToolDeps,
): Promise<Record<string, unknown>> {
  const { storage, projectId, taskId } = deps;
  switch (name) {
    case "list_links": {
      parseToolArgs(z.object({}), args);
      return { links: await getLinks(storage, projectId, taskId) };
    }
    case "attach_link": {
      const body = parseToolArgs(linkedDocSchema, args);
      return { links: await addLink(storage, projectId, taskId, body) };
    }
    case "detach_link": {
      const body = parseToolArgs(detachArgs, args);
      return {
        links: await removeLink(storage, projectId, taskId, body.docId),
      };
    }
    case "search_docs": {
      const body = parseToolArgs(searchBodySchema, args);
      const { client } = await deps.getClient();
      return { results: await client.search(body.query) };
    }
    case "list_collections": {
      parseToolArgs(z.object({}), args);
      const { client } = await deps.getClient();
      return { collections: await client.listCollections() };
    }
    case "preview_doc": {
      const body = parseToolArgs(previewArgs, args);
      const links = await getLinks(storage, projectId, taskId);
      const linked = links.find((link) => link.id === body.docId);
      if (!linked) {
        throw new OutlineToolError("Linked document not found.", 404);
      }
      const { client } = await deps.getClient();
      const info = await client.info(linked.id);
      const truncated = info.text.length > PREVIEW_MAX_CHARS;
      return {
        ...info,
        text: truncated ? info.text.slice(0, PREVIEW_MAX_CHARS) : info.text,
        truncated,
      };
    }
    case "create_doc": {
      const body = parseToolArgs(createDocumentBodySchema, args);
      const { client, defaultCollectionId } = await deps.getClient();
      const doc = await client.create(body, defaultCollectionId);
      const links = await addLink(storage, projectId, taskId, doc);
      return { doc, links };
    }
    default:
      throw new OutlineToolError(`Unknown tool: ${name}`, 400);
  }
}
