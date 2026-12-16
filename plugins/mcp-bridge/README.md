# kaneo-plugin-mcp-bridge

**Repository:** https://github.com/bakatrouble/kaneo-plugins/tree/main/plugins/mcp-bridge

An MCP (Model Context Protocol) **Streamable HTTP** endpoint inside Kaneo,
plus plugin support: MCP clients get the familiar `@kaneo/mcp` core tools and
can discover + call **any installed plugin's routes** as tools, authenticated
as the signed-in user.

Why not embed `@kaneo/mcp` itself? Its client is built for stdio with one
fixed credential (env API key or device-flow token). This bridge is stateless
and per-request: the caller's `Authorization`/cookie headers are forwarded to
the Kaneo API (same origin by default), so every MCP call acts as — and is
permission-checked as — the calling user, and each plugin's own guards still
enforce their rules. Tool names, descriptions, and REST paths mirror
`@kaneo/mcp`'s registry where they overlap.

Built with [`@kaneo/plugin-sdk`](https://kaneo.app/docs/core/plugins/writing-plugins)
(plugin API v1), server-only (no web entry). Tooling is Bun-based.

## Endpoint

```
POST /api/plugins/kaneo-plugin-mcp-bridge/mcp
```

Streamable HTTP, stateless, POST-only (no SSE stream; `GET` returns 405).
JSON-RPC 2.0 methods: `initialize`, `ping`, `tools/list`, `tools/call`;
notifications get `202` with no body. Batch arrays are answered per-item.
Requests must be authenticated by Kaneo first (session cookie or
`Authorization: Bearer <API key>`) — the bridge never acts anonymously.

## Tools

| Tool                | What it does                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `whoami`            | Current user (API-key `/api/user/me`, session fallback)                                                                                |
| `list_workspaces`   | Workspaces the caller can access                                                                                                       |
| `list_projects`     | Projects in a workspace (`includeArchived` optional)                                                                                   |
| `get_project`       | One project by ID                                                                                                                      |
| `list_tasks`        | Task page for a project; extra args pass through as query params                                                                       |
| `get_task`          | One task by ID                                                                                                                         |
| `search`            | Cross-entity search (`q`, optional `type`/`workspaceId`/`projectId`/`limit`)                                                           |
| `list_plugins`      | Host endpoint `GET /api/plugins?workspaceId=` — installed plugins + enabled state (secrets never returned)                             |
| `plugin_request`    | **Plugin support:** call another plugin's route as the caller, e.g. `{pluginId, method, path, body}` → `/api/plugins/<pluginId><path>` |
| `kaneo_request`     | Generic core-API escape hatch (`/api/...` only; plugin paths are rejected — use `plugin_request`)                                      |
| `list_plugin_tools` | **Discovery:** fetch a plugin's advertised MCP tools via the convention below (sanitized, capped at 100)                               |
| `plugin_tool_call`  | Call an advertised plugin tool by name via the same convention                                                                         |

Example: drive the Lead Ops plugin from an MCP client —

```json
{
  "name": "plugin_request",
  "arguments": {
    "pluginId": "kaneo-plugin-lead-ops",
    "method": "POST",
    "path": "/projects/<projectId>/slices",
    "body": { "id": "decomp157w:s44", "status": "gating" }
  }
}
```

Path guards reject `..`, `//`, backslashes, whitespace/control chars, and
oversized paths; plugin ids must match `^[a-z0-9][a-z0-9-]{0,63}$`. Upstream
responses are capped at 200K chars (noted when truncated); upstream errors
surface as MCP `isError` results with the Kaneo API's message.

## Plugin tool discovery convention

The plugin SDK has no tool registry, so discovery is a convention any plugin
can implement on its own routes:

- `GET /api/plugins/<pluginId>[/projects/<projectId>]/mcp/tools` →
  `{ "tools": [{ "name", "description", "inputSchema" }] }` (a bare array is
  also accepted)
- `POST /api/plugins/<pluginId>[/projects/<projectId>]/mcp/tools/call` with
  `{ "name": "<tool>", "arguments": { ... } }` → the tool's result (Lead Ops
  returns `{ "state": ... }`, like its other endpoints)

`list_plugin_tools {pluginId, projectId?}` fetches and sanitizes that list
(names/descriptions truncated, malformed entries dropped, max 100);
`plugin_tool_call {pluginId, projectId?, tool, arguments}` dispatches without
the client needing to know the underlying routes. Plugins that don't
implement the convention simply 404 there — `list_plugin_tools` says so, and
`plugin_request` remains the fallback for their raw routes.

`kaneo-plugin-lead-ops` implements the convention (project-scoped:
`upsert_slice`, `audit_slice`, `update_gate`, `set_queue`, `answer_decision`,
…) as the reference. `kaneo-plugin-outline` implements it at task scope —
pass `path=/projects/<projectId>/tasks/<taskId>` instead of `projectId`.

Full discovery flow for an MCP client: `list_plugins {workspaceId}` →
`list_plugin_tools {pluginId, projectId}` (or `path` for deeply nested
plugins) → `plugin_tool_call {tool, arguments}`.

## Client setup

Any MCP client with Streamable HTTP support, pointed at the endpoint with a
Kaneo API key:

```json
{
  "mcpServers": {
    "kaneo": {
      "url": "https://kaneo.example.com/api/plugins/kaneo-plugin-mcp-bridge/mcp",
      "headers": { "Authorization": "Bearer <KANEO_API_KEY>" }
    }
  }
}
```

Enable **MCP Bridge** for the workspace first (Settings → Workspace →
Plugins); plugin routes answer 404 in workspaces where it's off.

## Options

| Option (`kaneo.config.ts`) | Default            | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apiBaseUrl`               | _(request origin)_ | Base URL of the Kaneo API that auth is forwarded to. Same-origin deployments need nothing; set this when the API is hosted separately. Behind a TLS-terminating proxy the request origin is plain http and the proxy 308-redirects to https — the bridge follows same-host redirects with credentials preserved (fetch would otherwise strip `Authorization`), but setting the public https URL here avoids the hop entirely. |

```ts
import mcpBridge from "kaneo-plugin-mcp-bridge";

export default {
  plugins: [mcpBridge({ apiBaseUrl: "https://api.kaneo.example.com" })],
};
```

## Install in a Kaneo instance

Requires a Kaneo build containing the plugin loader (main/nightly builds as
of Dec 2026 — the published `2.50.0`/`2.53.0` images don't have it; see the
`kaneo-plugin-outline` README). Build + pack here (`bun install`,
`bun run build`, `bun pm pack`), `bun add` the tarball in your plugin
project, declare it above in `kaneo.config.mjs`, mount at `/kaneo:ro`,
restart, enable per workspace.

## Develop

```bash
bun install
bun run check        # typecheck + oxlint + oxfmt --check + bun test + build
bun run build:watch  # rebuild on change (restart the API after server changes)
bun test             # forwarder, tools, JSON-RPC protocol tests
```

## Vendored SDK

`@kaneo/plugin-sdk` is not published to npm yet (upstream `main`, Dec 2026).
`vendor/kaneo-plugin-sdk-0.1.0.tgz` is packed from `packages/plugin-sdk` in a
Kaneo checkout so `bun install` works today; rebuild it the same way as in
the `kaneo-plugin-outline` README, or switch the dev dependency to
`"@kaneo/plugin-sdk": "^0.1.0"` once upstream publishes it.
