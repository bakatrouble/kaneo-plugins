import { describe, expect, test } from "bun:test";
import {
  createOutlineClient,
  OutlineError,
  resolveCreatePayload,
  toLinkedDoc,
} from "./outline-client.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const config = {
  baseUrl: "https://wiki.example.com/",
  apiToken: "ol_api_secret",
};

describe("toLinkedDoc", () => {
  test("joins a relative document path to the base URL", () => {
    expect(
      toLinkedDoc(
        { id: "1", title: "Onboarding", url: "/doc/onboarding-abc" },
        "https://wiki.example.com",
      ),
    ).toEqual({
      id: "1",
      title: "Onboarding",
      url: "https://wiki.example.com/doc/onboarding-abc",
    });
  });

  test("falls back to urlId, then id", () => {
    expect(
      toLinkedDoc(
        { id: "1", title: "T", urlId: "abc" },
        "https://wiki.example.com",
      ).url,
    ).toBe("https://wiki.example.com/doc/abc");
    expect(
      toLinkedDoc({ id: "uuid-1", title: "T" }, "https://wiki.example.com").url,
    ).toBe("https://wiki.example.com/doc/uuid-1");
  });
});

describe("search", () => {
  test("maps documents.search results and sends auth + query", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = async (input: string, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return jsonResponse(200, {
        data: [
          {
            context: "hiring practices",
            document: {
              id: "doc-1",
              title: "Hiring",
              url: "/doc/hiring-xyz",
            },
          },
        ],
      });
    };

    const client = createOutlineClient(config, fetchFn);
    const results = await client.search("hiring");

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://wiki.example.com/api/documents.search");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer ol_api_secret");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      query: "hiring",
      limit: 8,
    });
    expect(results).toEqual([
      {
        id: "doc-1",
        title: "Hiring",
        url: "https://wiki.example.com/doc/hiring-xyz",
        snippet: "hiring practices",
      },
    ]);
  });
});

describe("create", () => {
  test("sends resolved payload with collection and publish", async () => {
    const bodies: unknown[] = [];
    const fetchFn = async (_input: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return jsonResponse(200, {
        data: { id: "doc-9", title: "New", url: "/doc/new-9" },
      });
    };

    const client = createOutlineClient(config, fetchFn);
    const doc = await client.create({ title: "New", text: "Body" }, "col-1");

    expect(bodies[0]).toEqual({
      title: "New",
      text: "Body",
      collectionId: "col-1",
      publish: true,
    });
    expect(doc.url).toBe("https://wiki.example.com/doc/new-9");
  });

  test("resolveCreatePayload rejects publish without a collection", () => {
    expect(() => resolveCreatePayload({ title: "T", publish: true })).toThrow(
      OutlineError,
    );
    expect(resolveCreatePayload({ title: "T" })).toEqual({
      title: "T",
      text: "",
      publish: false,
    });
  });
});

describe("errors", () => {
  test("maps upstream errors without leaking the token", async () => {
    const fetchFn = async () =>
      jsonResponse(401, {
        ok: false,
        error: "unauthorized",
        message: "Bad token",
      });
    const client = createOutlineClient(config, fetchFn);

    const error = await client.search("x").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OutlineError);
    const outlineError = error as OutlineError;
    expect(outlineError.status).toBe(401);
    expect(outlineError.message).toContain("Bad token");
    expect(outlineError.message).not.toContain("ol_api_secret");
  });

  test("maps network failures to 502", async () => {
    const fetchFn = async () => {
      throw new Error("ECONNREFUSED");
    };
    const client = createOutlineClient(config, fetchFn);
    const error = await client.info("doc-1").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OutlineError);
    expect((error as OutlineError).status).toBe(502);
    expect((error as OutlineError).code).toBe("outline_unavailable");
  });

  test("rejects an invalid payload shape", async () => {
    const fetchFn = async () => jsonResponse(200, { nope: true });
    const client = createOutlineClient(config, fetchFn);
    const error = await client
      .listCollections()
      .catch((caught: unknown) => caught);
    expect((error as OutlineError).code).toBe("invalid_response");
  });

  test("rejects a non-http base URL", () => {
    expect(() =>
      createOutlineClient({ baseUrl: "ftp://example.com", apiToken: "t" }),
    ).toThrow(OutlineError);
  });
});

describe("info and collections", () => {
  test("info returns text and updatedAt, collections maps id/name", async () => {
    const fetchFn = async (input: string) => {
      const url = String(input);
      if (url.endsWith("documents.info")) {
        return jsonResponse(200, {
          data: {
            id: "doc-1",
            title: "T",
            url: "/doc/t-1",
            text: "# Hello",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        });
      }
      return jsonResponse(200, {
        data: [{ id: "col-1", name: "Engineering" }],
      });
    };
    const client = createOutlineClient(config, fetchFn);

    expect(await client.info("doc-1")).toEqual({
      id: "doc-1",
      title: "T",
      url: "https://wiki.example.com/doc/t-1",
      text: "# Hello",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(await client.listCollections()).toEqual([
      { id: "col-1", name: "Engineering" },
    ]);
  });
});
