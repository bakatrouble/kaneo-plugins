import { describe, expect, test } from "bun:test";
import type { Forwarder, ForwardResult } from "./forward.js";
import { TOOL_DEFINITIONS, callTool } from "./tools.js";

function fakeForwarder(
  handler: (method: string, path: string) => ForwardResult,
): Forwarder & { calls: [string, string][] } {
  const calls: [string, string][] = [];
  return {
    calls,
    async request(method, path) {
      calls.push([method, path]);
      return handler(method, path);
    },
  };
}

const ok = (value: unknown): ForwardResult => ({
  status: 200,
  ok: true,
  text: JSON.stringify(value),
  truncated: false,
});

describe("tool definitions", () => {
  test("includes core reads plus plugin generic tools", () => {
    const names = TOOL_DEFINITIONS.map((tool) => tool.name);
    expect(names).toContain("whoami");
    expect(names).toContain("list_plugins");
    expect(names).toContain("plugin_request");
    expect(names).toContain("kaneo_request");
    for (const tool of TOOL_DEFINITIONS) {
      expect(tool.description.length).toBeGreaterThan(10);
      expect(tool.inputSchema.type).toBe("object");
    }
  });
});

describe("callTool core reads", () => {
  test("list_projects builds the @kaneo/mcp path", async () => {
    const forwarder = fakeForwarder(() => ok([{ id: "p1" }]));
    const result = await callTool(
      "list_projects",
      { workspaceId: "ws-1", includeArchived: true },
      forwarder,
    );
    expect(forwarder.calls).toEqual([
      ["GET", "/api/project?workspaceId=ws-1&includeArchived=true"],
    ]);
    expect(result.isError).toBeUndefined();
    expect(result.content[0]!.text).toContain('"p1"');
  });

  test("list_tasks passes extra args as query params", async () => {
    const forwarder = fakeForwarder(() => ok({ data: [] }));
    await callTool(
      "list_tasks",
      { projectId: "proj 1", page: 2, limit: 10, status: undefined },
      forwarder,
    );
    expect(forwarder.calls).toEqual([
      ["GET", "/api/task/tasks/proj%201?page=2&limit=10"],
    ]);
  });

  test("whoami tries API key endpoint then session fallback", async () => {
    const forwarder = fakeForwarder((_method, path) => {
      if (path === "/api/user/me") {
        return { status: 401, ok: false, text: "{}", truncated: false };
      }
      return ok({ user: { id: "u1", name: "Ada", email: "a@x.io" } });
    });
    const result = await callTool("whoami", {}, forwarder);
    expect(result.content[0]!.text).toContain('"Ada"');
    expect(forwarder.calls.map(([, path]) => path)).toEqual([
      "/api/user/me",
      "/api/auth/get-session",
    ]);
  });

  test("validation failure is an error result, upstream 403 surfaces detail", async () => {
    const forwarder = fakeForwarder(() => ({
      status: 403,
      ok: false,
      text: JSON.stringify({ message: "Forbidden" }),
      truncated: false,
    }));
    const invalid = await callTool("list_projects", {}, forwarder);
    expect(invalid.isError).toBe(true);

    const denied = await callTool(
      "list_projects",
      { workspaceId: "ws-1" },
      forwarder,
    );
    expect(denied.isError).toBe(true);
    expect(denied.content[0]!.text).toContain("HTTP 403: Forbidden");
  });
});

describe("plugin support tools", () => {
  test("list_plugins uses the host endpoint", async () => {
    const forwarder = fakeForwarder(() =>
      ok([{ id: "kaneo-plugin-lead-ops", enabled: true }]),
    );
    await callTool("list_plugins", { workspaceId: "ws 1" }, forwarder);
    expect(forwarder.calls).toEqual([
      ["GET", "/api/plugins?workspaceId=ws%201"],
    ]);
  });

  test("plugin_request composes /api/plugins/<id><path> and rejects bad ids/paths", async () => {
    const forwarder = fakeForwarder(() => ok({ ok: true }));
    const good = await callTool(
      "plugin_request",
      {
        pluginId: "kaneo-plugin-lead-ops",
        method: "POST",
        path: "/projects/p1/slices",
        body: { id: "s1" },
      },
      forwarder,
    );
    expect(good.isError).toBeUndefined();
    expect(forwarder.calls).toEqual([
      ["POST", "/api/plugins/kaneo-plugin-lead-ops/projects/p1/slices"],
    ]);

    for (const bad of [
      { pluginId: "Bad_Id", method: "GET", path: "/x" },
      { pluginId: "ok-plugin", method: "GET", path: "../secret" },
      { pluginId: "ok-plugin", method: "GET", path: "//evil.com/x" },
      { pluginId: "ok-plugin", method: "FETCH", path: "/x" },
    ]) {
      const result = await callTool("plugin_request", bad, forwarder);
      expect(result.isError).toBe(true);
    }
    expect(forwarder.calls).toHaveLength(1);
  });

  test("kaneo_request rejects plugin paths (must use plugin_request)", async () => {
    const forwarder = fakeForwarder(() => ok({}));
    const bad = await callTool(
      "kaneo_request",
      {
        method: "GET",
        path: "/api/plugins/kaneo-plugin-lead-ops/projects/p1/state",
      },
      forwarder,
    );
    expect(bad.isError).toBe(true);
    expect(forwarder.calls).toEqual([]);

    const good = await callTool(
      "kaneo_request",
      { method: "GET", path: "/api/task/t1" },
      forwarder,
    );
    expect(good.isError).toBeUndefined();
    expect(forwarder.calls).toEqual([["GET", "/api/task/t1"]]);
  });

  test("list_plugin_tools discovers project-scoped advertised tools and sanitizes", async () => {
    const advertised = {
      tools: [
        {
          name: "upsert_slice",
          description: "Create or update a slice.",
          inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
          },
        },
        { name: 42 },
        "garbage",
        { name: "audit_slice" },
      ],
    };
    const forwarder = fakeForwarder(() => ok(advertised));
    const result = await callTool(
      "list_plugin_tools",
      { pluginId: "kaneo-plugin-lead-ops", projectId: "p1" },
      forwarder,
    );
    expect(forwarder.calls).toEqual([
      ["GET", "/api/plugins/kaneo-plugin-lead-ops/projects/p1/mcp/tools"],
    ]);
    const parsed = JSON.parse(result.content[0]!.text) as {
      pluginId: string;
      tools: { name: string; inputSchema: unknown }[];
    };
    expect(parsed.pluginId).toBe("kaneo-plugin-lead-ops");
    expect(parsed.tools.map((t) => t.name)).toEqual([
      "upsert_slice",
      "audit_slice",
    ]);
    // Missing inputSchema gets a default object schema.
    expect(parsed.tools[1]!.inputSchema).toEqual({
      type: "object",
      properties: {},
    });
  });

  test("list_plugin_tools without projectId uses the plugin root convention", async () => {
    const forwarder = fakeForwarder(() => ok({ tools: [] }));
    await callTool("list_plugin_tools", { pluginId: "some-plugin" }, forwarder);
    expect(forwarder.calls).toEqual([
      ["GET", "/api/plugins/some-plugin/mcp/tools"],
    ]);
  });

  test("list_plugin_tools 404 explains the plugin does not advertise tools", async () => {
    const forwarder = fakeForwarder(() => ({
      status: 404,
      ok: false,
      text: "",
      truncated: false,
    }));
    const result = await callTool(
      "list_plugin_tools",
      { pluginId: "kaneo-plugin-outline", projectId: "p1" },
      forwarder,
    );
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("does not advertise MCP tools");
    expect(result.content[0]!.text).toContain("plugin_request");
  });

  test("plugin_tool_call posts {name, arguments} to the convention endpoint", async () => {
    const bodies: unknown[] = [];
    const forwarder: Forwarder = {
      async request(_method, path, body) {
        bodies.push({ path, body });
        return ok({ state: { version: 1 } });
      },
    };
    const result = await callTool(
      "plugin_tool_call",
      {
        pluginId: "kaneo-plugin-lead-ops",
        projectId: "p1",
        tool: "audit_slice",
        arguments: { sliceId: "s1", verdict: "pass" },
      },
      forwarder,
    );
    expect(result.isError).toBeUndefined();
    expect(bodies).toEqual([
      {
        path: "/api/plugins/kaneo-plugin-lead-ops/projects/p1/mcp/tools/call",
        body: {
          name: "audit_slice",
          arguments: { sliceId: "s1", verdict: "pass" },
        },
      },
    ]);
  });

  test("path override reaches deeply nested (task-scoped) plugin tools", async () => {
    const forwarder = fakeForwarder(() =>
      ok({ tools: [{ name: "list_links" }] }),
    );
    const listed = await callTool(
      "list_plugin_tools",
      {
        pluginId: "kaneo-plugin-outline",
        path: "/projects/p1/tasks/t1",
      },
      forwarder,
    );
    expect(listed.isError).toBeUndefined();
    expect(forwarder.calls).toEqual([
      [
        "GET",
        "/api/plugins/kaneo-plugin-outline/projects/p1/tasks/t1/mcp/tools",
      ],
    ]);

    const called = await callTool(
      "plugin_tool_call",
      {
        pluginId: "kaneo-plugin-outline",
        path: "/projects/p1/tasks/t1",
        tool: "search_docs",
        arguments: { query: "hiring" },
      },
      forwarder,
    );
    expect(called.isError).toBeUndefined();
    expect(forwarder.calls.at(-1)).toEqual([
      "POST",
      "/api/plugins/kaneo-plugin-outline/projects/p1/tasks/t1/mcp/tools/call",
    ]);

    const bad = await callTool(
      "list_plugin_tools",
      { pluginId: "kaneo-plugin-outline", path: "/../secret" },
      forwarder,
    );
    expect(bad.isError).toBe(true);
    expect(forwarder.calls).toHaveLength(2);
  });

  test("unknown tool throws UnknownToolError", async () => {
    const forwarder = fakeForwarder(() => ok({}));
    await expect(callTool("nope", {}, forwarder)).rejects.toThrow(
      "Unknown tool",
    );
  });
});
