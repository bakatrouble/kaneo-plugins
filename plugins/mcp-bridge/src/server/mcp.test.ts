import { describe, expect, test } from "bun:test";
import type { Forwarder } from "./forward.js";
import { handleJsonRpc } from "./mcp.js";

const forwarder: Forwarder = {
  async request() {
    return { status: 200, ok: true, text: "[]", truncated: false };
  },
};

describe("handleJsonRpc", () => {
  test("initialize negotiates version and advertises tools", async () => {
    const response = (await handleJsonRpc(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1" },
        },
      },
      forwarder,
    )) as { result: { protocolVersion: string; serverInfo: { name: string } } };
    expect(response.result.protocolVersion).toBe("2025-03-26");
    expect(response.result.serverInfo.name).toBe("kaneo-mcp-bridge");
  });

  test("notifications produce no response; ping answers", async () => {
    expect(
      await handleJsonRpc(
        { jsonrpc: "2.0", method: "notifications/initialized" },
        forwarder,
      ),
    ).toBeNull();
    const ping = (await handleJsonRpc(
      { jsonrpc: "2.0", id: 2, method: "ping" },
      forwarder,
    )) as { jsonrpc: string; id: number; result: unknown };
    expect(ping).toEqual({ jsonrpc: "2.0", id: 2, result: {} });
  });

  test("tools/list includes plugin_request; tools/call dispatches", async () => {
    const list = (await handleJsonRpc(
      { jsonrpc: "2.0", id: 3, method: "tools/list" },
      forwarder,
    )) as { result: { tools: { name: string }[] } };
    expect(list.result.tools.map((t) => t.name)).toContain("plugin_request");

    const call = (await handleJsonRpc(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "list_workspaces", arguments: {} },
      },
      forwarder,
    )) as { result: { content: { text: string }[] } };
    expect(call.result.content[0]!.text).toBe("[]");
  });

  test("unknown tool and unknown method are JSON-RPC errors", async () => {
    const unknownTool = (await handleJsonRpc(
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "nope", arguments: {} },
      },
      forwarder,
    )) as { error: { code: number } };
    expect(unknownTool.error.code).toBe(-32602);

    const unknownMethod = (await handleJsonRpc(
      { jsonrpc: "2.0", id: 6, method: "resources/list" },
      forwarder,
    )) as { error: { code: number } };
    expect(unknownMethod.error.code).toBe(-32601);
  });

  test("batch arrays answer each request", async () => {
    const batch = (await handleJsonRpc(
      [
        { jsonrpc: "2.0", id: 1, method: "ping" },
        { jsonrpc: "2.0", method: "notifications/cancelled" },
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
      ],
      forwarder,
    )) as { id: number }[];
    expect(batch.map((r) => r.id)).toEqual([1, 2]);
  });
});
