import type { Forwarder } from "./forward.js";
import { TOOL_DEFINITIONS, UnknownToolError, callTool } from "./tools.js";

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const SERVER_NAME = "kaneo-mcp-bridge";
export const SERVER_VERSION = "0.1.0";

type JsonRpcId = string | number | null;

type JsonRpcRequest = {
  jsonrpc?: unknown;
  id?: JsonRpcId;
  method?: unknown;
  params?: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function success(id: JsonRpcId, result: unknown): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result };
}

function failure(
  id: JsonRpcId,
  code: number,
  message: string,
): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

async function handleOne(
  request: unknown,
  forwarder: Forwarder,
): Promise<Record<string, unknown> | null> {
  if (!isRecord(request) || typeof request.method !== "string") {
    return failure(null, -32600, "Invalid Request");
  }
  const method: unknown = request.method;
  const params: Record<string, unknown> = isRecord(request.params)
    ? request.params
    : {};
  const hasId = "id" in request;
  const rawId: unknown = hasId ? request.id : null;
  const id: JsonRpcId =
    typeof rawId === "string" || typeof rawId === "number" ? rawId : null;

  // Notifications (no id) never get a response.
  if (!hasId) return null;

  switch (method) {
    case "initialize": {
      const requested = params?.protocolVersion;
      return success(id, {
        protocolVersion:
          typeof requested === "string" && requested
            ? requested
            : MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        instructions:
          "Kaneo MCP bridge. Core tools mirror @kaneo/mcp; use plugin_request to call other plugins' routes and list_plugins to discover them.",
      });
    }
    case "ping":
      return success(id, {});
    case "tools/list":
      return success(id, { tools: TOOL_DEFINITIONS });
    case "tools/call": {
      const name = params?.name;
      if (typeof name !== "string" || !name) {
        return failure(id, -32602, "tools/call requires a tool name");
      }
      try {
        const result = await callTool(name, params?.arguments ?? {}, forwarder);
        return success(id, result);
      } catch (error) {
        if (error instanceof UnknownToolError) {
          return failure(id, -32602, error.message);
        }
        throw error;
      }
    }
    default:
      return failure(id, -32601, `Method not found: ${method}`);
  }
}

export async function handleJsonRpc(
  payload: unknown,
  forwarder: Forwarder,
): Promise<unknown> {
  if (Array.isArray(payload)) {
    const responses: Record<string, unknown>[] = [];
    for (const item of payload) {
      const response = await handleOne(item, forwarder);
      if (response) responses.push(response);
    }
    return responses.length > 0 ? responses : null;
  }
  return handleOne(payload, forwarder);
}

export type { JsonRpcRequest };
