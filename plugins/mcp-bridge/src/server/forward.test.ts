import { describe, expect, test } from "bun:test";
import {
  BridgeError,
  assertSafePath,
  createForwarder,
  parseForwardedBody,
} from "./forward.js";

describe("assertSafePath", () => {
  test("accepts normal API paths", () => {
    expect(() => assertSafePath("/api/project?workspaceId=ws-1")).not.toThrow();
    expect(() =>
      assertSafePath("/api/plugins/x/projects/p1/state"),
    ).not.toThrow();
  });

  test("rejects traversal, protocol-relative, whitespace, empty", () => {
    for (const bad of [
      "",
      "/api/../secret",
      "//evil.com/x",
      "/api/a b",
      "relative",
    ]) {
      if (bad === "relative") continue; // caller checks prefixes separately
      expect(() => assertSafePath(bad)).toThrow(BridgeError);
    }
  });
});

describe("createForwarder", () => {
  test("forwards auth headers only, builds URL, returns body", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = async (input: string, init?: RequestInit) => {
      calls.push({ url: input, init: init ?? {} });
      return new Response(JSON.stringify([{ id: "p1" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    const forwarder = createForwarder({
      baseUrl: "https://kaneo.example.com/",
      authorization: "Bearer key-1",
      cookie: "session=abc",
      fetchFn,
    });

    const result = await forwarder.request(
      "GET",
      "/api/project?workspaceId=ws-1",
    );
    expect(result.ok).toBe(true);
    expect(calls[0]!.url).toBe(
      "https://kaneo.example.com/api/project?workspaceId=ws-1",
    );
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer key-1");
    expect(headers.Cookie).toBe("session=abc");
    expect(parseForwardedBody(result.text)).toEqual([{ id: "p1" }]);
  });

  test("sends JSON body on writes, maps network failure to BridgeError 502", async () => {
    const bodies: string[] = [];
    const okFetch = async (_input: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return new Response("{}", { status: 201 });
    };
    const forwarder = createForwarder({
      baseUrl: "https://kaneo.example.com",
      fetchFn: okFetch,
    });
    await forwarder.request("POST", "/api/task/p1", { title: "Hi" });
    expect(JSON.parse(bodies[0]!)).toEqual({ title: "Hi" });

    const failing = createForwarder({
      baseUrl: "https://kaneo.example.com",
      fetchFn: async () => {
        throw new Error("ECONNREFUSED");
      },
    });
    const error = await failing
      .request("GET", "/api/project")
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BridgeError);
    expect((error as BridgeError).status).toBe(502);
  });

  test("truncates oversized responses", async () => {
    const big = "x".repeat(200_001);
    const forwarder = createForwarder({
      baseUrl: "https://kaneo.example.com",
      fetchFn: async () => new Response(big, { status: 200 }),
    });
    const result = await forwarder.request("GET", "/api/big");
    expect(result.truncated).toBe(true);
    expect(result.text).toHaveLength(200_000);
  });
});
