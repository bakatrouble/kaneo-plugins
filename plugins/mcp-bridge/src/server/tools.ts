import { z } from "zod";
import {
  BridgeError,
  parseForwardedBody,
  assertPluginId,
  assertSafePath,
  type Forwarder,
  type ForwardResult,
} from "./forward.js";

export type McpToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

export class UnknownToolError extends Error {
  constructor(name: string) {
    super(`Unknown tool: ${name}`);
    this.name = "UnknownToolError";
  }
}

function textResult(text: string, isError = false): McpToolResult {
  return {
    content: [{ type: "text", text }],
    ...(isError ? { isError: true } : {}),
  };
}

function resultFromForward(result: ForwardResult): McpToolResult {
  if (!result.ok) {
    const parsed = parseForwardedBody(result.text);
    let detail: string;
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      "message" in parsed &&
      typeof (parsed as { message: unknown }).message === "string"
    ) {
      detail = (parsed as { message: string }).message;
    } else if (typeof parsed === "string" && parsed.length > 0) {
      detail = parsed.length > 500 ? `${parsed.slice(0, 500)}…` : parsed;
    } else {
      detail = `HTTP ${result.status}`;
    }
    return textResult(`HTTP ${result.status}: ${detail}`, true);
  }
  const parsed = parseForwardedBody(result.text);
  const text =
    typeof parsed === "string" ? parsed : JSON.stringify(parsed, null, 2);
  return textResult(
    result.truncated ? `${text}\n... (response truncated)` : text,
  );
}

const nonEmpty = z.string().trim().min(1);
const httpMethod = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]);

const whoamiArgs = z.object({});
const listWorkspacesArgs = z.object({});
const listProjectsArgs = z.object({
  workspaceId: nonEmpty,
  includeArchived: z.boolean().optional(),
});
const getProjectArgs = z.object({ id: nonEmpty });
const listTasksArgs = z
  .object({ projectId: nonEmpty })
  .passthrough()
  .transform((value) => value as Record<string, unknown>);
const getTaskArgs = z.object({ taskId: nonEmpty });
const searchArgs = z.object({
  q: nonEmpty,
  type: z
    .enum(["all", "tasks", "projects", "workspaces", "comments", "activities"])
    .optional(),
  workspaceId: z.string().trim().min(1).optional(),
  projectId: z.string().trim().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
const listPluginsArgs = z.object({ workspaceId: nonEmpty });
const pluginRequestArgs = z.object({
  pluginId: nonEmpty,
  method: httpMethod,
  path: nonEmpty,
  body: z.unknown().optional(),
});
const kaneoRequestArgs = z.object({
  method: httpMethod,
  path: nonEmpty,
  body: z.unknown().optional(),
});
const listPluginToolsArgs = z.object({
  pluginId: nonEmpty,
  projectId: z.string().trim().min(1).optional(),
  path: z.string().trim().min(1).optional(),
});
const pluginToolCallArgs = z.object({
  pluginId: nonEmpty,
  projectId: z.string().trim().min(1).optional(),
  path: z.string().trim().min(1).optional(),
  tool: nonEmpty,
  arguments: z.record(z.string(), z.unknown()).optional(),
});

export type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

const objectSchema = (
  properties: Record<string, unknown>,
  required: string[] = [],
  additionalProperties = false,
): Record<string, unknown> => ({
  type: "object",
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties,
});

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: "whoami",
    description:
      "Return the current Kaneo user for the caller's authentication (API key or session).",
    inputSchema: objectSchema({}),
  },
  {
    name: "list_workspaces",
    description: "List workspaces the signed-in user can access.",
    inputSchema: objectSchema({}),
  },
  {
    name: "list_projects",
    description: "List projects in a workspace.",
    inputSchema: objectSchema(
      {
        workspaceId: { type: "string" },
        includeArchived: { type: "boolean" },
      },
      ["workspaceId"],
    ),
  },
  {
    name: "get_project",
    description: "Get a single project by ID.",
    inputSchema: objectSchema({ id: { type: "string" } }, ["id"]),
  },
  {
    name: "list_tasks",
    description:
      "List a bounded page of tasks for a project. Extra arguments (page, limit, status, filters) are passed through as query parameters.",
    inputSchema: objectSchema(
      { projectId: { type: "string" } },
      ["projectId"],
      true,
    ),
  },
  {
    name: "get_task",
    description: "Get a task by ID.",
    inputSchema: objectSchema({ taskId: { type: "string" } }, ["taskId"]),
  },
  {
    name: "search",
    description:
      "Search across tasks, projects, workspaces, comments, and activities.",
    inputSchema: objectSchema(
      {
        q: { type: "string" },
        type: {
          type: "string",
          enum: [
            "all",
            "tasks",
            "projects",
            "workspaces",
            "comments",
            "activities",
          ],
        },
        workspaceId: { type: "string" },
        projectId: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
      ["q"],
    ),
  },
  {
    name: "list_plugins",
    description:
      "List plugins installed on this Kaneo instance with their enabled state in a workspace (secret values are never returned).",
    inputSchema: objectSchema({ workspaceId: { type: "string" } }, [
      "workspaceId",
    ]),
  },
  {
    name: "plugin_request",
    description:
      "Call an HTTP route of another installed Kaneo plugin as the signed-in user, e.g. pluginId=lead-ops style plugins expose their write APIs. The target plugin's own guards enforce permissions. Path is relative to the plugin root, e.g. /projects/<projectId>/state.",
    inputSchema: objectSchema(
      {
        pluginId: { type: "string" },
        method: {
          type: "string",
          enum: ["GET", "POST", "PUT", "PATCH", "DELETE"],
        },
        path: { type: "string" },
        body: {},
      },
      ["pluginId", "method", "path"],
    ),
  },
  {
    name: "list_plugin_tools",
    description:
      "Discover the MCP tools a plugin advertises (tool-discovery convention: GET /api/plugins/<pluginId>[/projects/<projectId>]/mcp/tools). Plugins without the convention return an error here; their routes remain callable via plugin_request.",
    inputSchema: objectSchema(
      {
        pluginId: { type: "string" },
        projectId: { type: "string" },
        path: { type: "string" },
      },
      ["pluginId"],
    ),
  },
  {
    name: "plugin_tool_call",
    description:
      "Call an advertised plugin tool by name (convention: POST /api/plugins/<pluginId>[/projects/<projectId>]/mcp/tools/call with {name, arguments}). Use list_plugin_tools to discover tool names and schemas first. For deeply nested plugins (e.g. task-scoped tools), pass path=/projects/<id>/tasks/<id> instead of projectId.",
    inputSchema: objectSchema(
      {
        pluginId: { type: "string" },
        projectId: { type: "string" },
        path: { type: "string" },
        tool: { type: "string" },
        arguments: { type: "object" },
      },
      ["pluginId", "tool"],
    ),
  },
  {
    name: "kaneo_request",
    description:
      "Call a core Kaneo REST API path as the signed-in user (escape hatch mirroring @kaneo/mcp's underlying client). Path must start with /api/ and must not be a plugin path — use plugin_request for plugins.",
    inputSchema: objectSchema(
      {
        method: {
          type: "string",
          enum: ["GET", "POST", "PUT", "PATCH", "DELETE"],
        },
        path: { type: "string" },
        body: {},
      },
      ["method", "path"],
    ),
  },
];

type AdvertisedTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

function sanitizeAdvertisedTools(text: string): AdvertisedTool[] {
  const parsed = parseForwardedBody(text);
  const list: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed !== null &&
        typeof parsed === "object" &&
        "tools" in parsed &&
        Array.isArray((parsed as { tools: unknown }).tools)
      ? ((parsed as { tools: unknown[] }).tools as unknown[])
      : [];
  const tools: AdvertisedTool[] = [];
  for (const item of list.slice(0, 100)) {
    if (
      typeof item !== "object" ||
      item === null ||
      !("name" in item) ||
      typeof (item as { name: unknown }).name !== "string"
    ) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const name = (record.name as string).slice(0, 128);
    if (!name) continue;
    tools.push({
      name,
      description:
        typeof record.description === "string"
          ? record.description.slice(0, 1000)
          : "",
      inputSchema:
        typeof record.inputSchema === "object" &&
        record.inputSchema !== null &&
        !Array.isArray(record.inputSchema)
          ? (record.inputSchema as Record<string, unknown>)
          : { type: "object", properties: {} },
    });
  }
  return tools;
}

function pluginPrefix(
  pluginId: string,
  projectId: string | undefined,
  path?: string,
): string {
  assertPluginId(pluginId);
  if (path !== undefined) {
    if (!path.startsWith("/") || path.startsWith("//")) {
      throw new BridgeError(
        "Path must start with a single /.",
        400,
        "invalid_path",
      );
    }
    assertSafePath(path);
    return `/api/plugins/${pluginId}${path}`;
  }
  const scope = projectId ? `/projects/${encodeURIComponent(projectId)}` : "";
  return `/api/plugins/${pluginId}${scope}`;
}

function parseArgs<T>(
  schema: z.ZodType<T>,
  args: unknown,
): { ok: true; data: T } | { ok: false; error: McpToolResult } {
  const parsed = schema.safeParse(args ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      error: textResult(z.prettifyError(parsed.error), true),
    };
  }
  return { ok: true, data: parsed.data };
}

async function runWhoami(forwarder: Forwarder): Promise<McpToolResult> {
  const byApiKey = await forwarder.request("GET", "/api/user/me");
  if (byApiKey.ok) return resultFromForward(byApiKey);
  const bySession = await forwarder.request("GET", "/api/auth/get-session");
  if (bySession.ok) {
    const parsed = parseForwardedBody(bySession.text);
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      "user" in parsed &&
      (parsed as { user: unknown }).user !== null
    ) {
      return textResult(
        JSON.stringify((parsed as { user: unknown }).user, null, 2),
      );
    }
    return textResult("null");
  }
  return resultFromForward(byApiKey);
}

export async function callTool(
  name: string,
  args: unknown,
  forwarder: Forwarder,
): Promise<McpToolResult> {
  try {
    switch (name) {
      case "whoami": {
        const parsed = parseArgs(whoamiArgs, args);
        if (!parsed.ok) return parsed.error;
        return runWhoami(forwarder);
      }
      case "list_workspaces": {
        const parsed = parseArgs(listWorkspacesArgs, args);
        if (!parsed.ok) return parsed.error;
        return resultFromForward(
          await forwarder.request("GET", "/api/auth/organization/list"),
        );
      }
      case "list_projects": {
        const parsed = parseArgs(listProjectsArgs, args);
        if (!parsed.ok) return parsed.error;
        const qs = new URLSearchParams({
          workspaceId: parsed.data.workspaceId,
        });
        if (parsed.data.includeArchived === true) {
          qs.set("includeArchived", "true");
        }
        return resultFromForward(
          await forwarder.request("GET", `/api/project?${qs.toString()}`),
        );
      }
      case "get_project": {
        const parsed = parseArgs(getProjectArgs, args);
        if (!parsed.ok) return parsed.error;
        return resultFromForward(
          await forwarder.request(
            "GET",
            `/api/project/${encodeURIComponent(parsed.data.id)}`,
          ),
        );
      }
      case "list_tasks": {
        const parsed = parseArgs(listTasksArgs, args);
        if (!parsed.ok) return parsed.error;
        const { projectId, ...rest } = parsed.data;
        const qs = new URLSearchParams();
        for (const [key, value] of Object.entries(rest)) {
          if (value === undefined || value === null) continue;
          if (typeof value === "object") continue;
          qs.set(key, String(value));
        }
        const query = qs.toString();
        const path = `/api/task/tasks/${encodeURIComponent(String(projectId))}${query ? `?${query}` : ""}`;
        return resultFromForward(await forwarder.request("GET", path));
      }
      case "get_task": {
        const parsed = parseArgs(getTaskArgs, args);
        if (!parsed.ok) return parsed.error;
        return resultFromForward(
          await forwarder.request(
            "GET",
            `/api/task/${encodeURIComponent(parsed.data.taskId)}`,
          ),
        );
      }
      case "search": {
        const parsed = parseArgs(searchArgs, args);
        if (!parsed.ok) return parsed.error;
        const qs = new URLSearchParams({ q: parsed.data.q });
        if (parsed.data.type) qs.set("type", parsed.data.type);
        if (parsed.data.workspaceId) {
          qs.set("workspaceId", parsed.data.workspaceId);
        }
        if (parsed.data.projectId) {
          qs.set("projectId", parsed.data.projectId);
        }
        if (parsed.data.limit !== undefined) {
          qs.set("limit", String(parsed.data.limit));
        }
        return resultFromForward(
          await forwarder.request("GET", `/api/search?${qs.toString()}`),
        );
      }
      case "list_plugins": {
        const parsed = parseArgs(listPluginsArgs, args);
        if (!parsed.ok) return parsed.error;
        return resultFromForward(
          await forwarder.request(
            "GET",
            `/api/plugins?workspaceId=${encodeURIComponent(parsed.data.workspaceId)}`,
          ),
        );
      }
      case "plugin_request": {
        const parsed = parseArgs(pluginRequestArgs, args);
        if (!parsed.ok) return parsed.error;
        const { pluginId, method, path, body } = parsed.data;
        assertPluginId(pluginId);
        if (!path.startsWith("/") || path.startsWith("//")) {
          throw new BridgeError(
            "Path must start with a single /.",
            400,
            "invalid_path",
          );
        }
        assertSafePath(path);
        return resultFromForward(
          await forwarder.request(
            method,
            `/api/plugins/${pluginId}${path}`,
            body,
          ),
        );
      }
      case "list_plugin_tools": {
        const parsed = parseArgs(listPluginToolsArgs, args);
        if (!parsed.ok) return parsed.error;
        const { pluginId, projectId, path: basePath } = parsed.data;
        const path = `${pluginPrefix(pluginId, projectId, basePath)}/mcp/tools`;
        assertSafePath(path);
        const forwarded = await forwarder.request("GET", path);
        if (!forwarded.ok) {
          return textResult(
            `Plugin ${pluginId} does not advertise MCP tools (HTTP ${forwarded.status} at ${path}). Use list_plugins to check it is enabled, or call its routes with plugin_request.`,
            true,
          );
        }
        const tools = sanitizeAdvertisedTools(forwarded.text);
        return textResult(JSON.stringify({ pluginId, tools }, null, 2));
      }
      case "plugin_tool_call": {
        const parsed = parseArgs(pluginToolCallArgs, args);
        if (!parsed.ok) return parsed.error;
        const {
          pluginId,
          projectId,
          path: basePath,
          tool,
          arguments: toolArgs,
        } = parsed.data;
        const path = `${pluginPrefix(pluginId, projectId, basePath)}/mcp/tools/call`;
        assertSafePath(path);
        return resultFromForward(
          await forwarder.request("POST", path, {
            name: tool,
            arguments: toolArgs ?? {},
          }),
        );
      }
      case "kaneo_request": {
        const parsed = parseArgs(kaneoRequestArgs, args);
        if (!parsed.ok) return parsed.error;
        const { method, path, body } = parsed.data;
        if (
          !path.startsWith("/api/") ||
          path === "/api/plugins" ||
          path.startsWith("/api/plugins/")
        ) {
          throw new BridgeError(
            "Path must start with /api/ and must not target plugins; use plugin_request for plugins.",
            400,
            "invalid_path",
          );
        }
        assertSafePath(path);
        return resultFromForward(await forwarder.request(method, path, body));
      }
      default:
        throw new UnknownToolError(name);
    }
  } catch (error) {
    if (error instanceof UnknownToolError) throw error;
    if (error instanceof BridgeError) {
      return textResult(error.message, true);
    }
    return textResult(
      error instanceof Error ? error.message : String(error),
      true,
    );
  }
}
