# kaneo-plugin-outline

Link [Outline](https://www.getoutline.com) documents to Kaneo tasks: search the
wiki from the task panel, attach documents, preview them inline, and create a
new Outline document from a task (pre-filled with the task title and
description). The Outline API token stays on the server — workspace settings
hold it as a secret and the browser never sees it.

**Repository:** https://github.com/bakatrouble/kaneo-plugins/tree/main/plugins/outline — prebuilt
tarballs are attached to GitHub releases for install without a local build.

Built with [`@kaneo/plugin-sdk`](https://kaneo.app/docs/core/plugins/writing-plugins)
against the current plugin API (`PLUGIN_API_VERSION = 1`). Tooling is
Bun-based: `bun install`, `bun test`, oxlint, oxfmt.

## Anatomy

```
kaneo-plugin-outline/
├── package.json          exports for ".", "./server", "./web"; engines.kaneo
├── tsconfig.json
├── src/
│   ├── index.ts          definePlugin(import.meta.url, { options }) factory
│   ├── server.ts         defineServer(plugin, { settings, setup })
│   ├── server/
│   │   ├── settings.ts   workspace settings: baseUrl, apiToken (secret), defaultCollectionId
│   │   ├── config.ts     resolve effective base URL + token per workspace
│   │   ├── outline-client.ts  Outline REST client (search/info/create/collections)
│   │   ├── links.ts      per-workspace storage: linked docs per project+task
│   │   ├── routes.ts     guarded Hono routes under /api/plugins/kaneo-plugin-outline/
│   │   ├── events.ts     task.deleted / task.moved / project.moved storage moves
│   │   └── schemas.ts    zod request validation
│   ├── web.tsx           defineWeb({ taskPanels: [...] })
│   ├── web.css           plain CSS with kop- prefix, Kaneo CSS variables
│   └── web/
│       ├── outline-panel.tsx  task panel UI
│       ├── use-outline.ts     TanStack Query hooks over usePluginApi()
│       ├── preview.tsx        safe markdown-lite preview renderer
│       ├── markdown.ts        block parser for the preview
│       └── translations.ts    en-US strings
└── vendor/
    └── kaneo-plugin-sdk-0.1.0.tgz   see "Vendored SDK" below
```

## Routes

Mounted under `/api/plugins/kaneo-plugin-outline/`. Every route goes through a
`kaneo.guard` (permission + plugin-enabled check, sets `workspaceId`).

| Route                                                         | Guard            | Purpose                                |
| ------------------------------------------------------------- | ---------------- | -------------------------------------- |
| `GET /projects/:projectId/tasks/:taskId/links`                | task `read`      | Linked docs for a task                 |
| `POST /projects/:projectId/tasks/:taskId/links`               | task `update`    | Attach `{ id, title, url }`            |
| `DELETE /projects/:projectId/tasks/:taskId/links/:docId`      | task `update`    | Detach a doc                           |
| `GET /projects/:projectId/tasks/:taskId/links/:docId/preview` | task `read`      | Preview a linked doc (20k char cap)    |
| `POST /projects/:projectId/tasks/:taskId/documents`           | task `update`    | Create a doc from the task and link it |
| `POST /workspaces/:workspaceId/search`                        | workspace `read` | Search Outline (`documents.search`)    |
| `GET /workspaces/:workspaceId/collections`                    | workspace `read` | Collections for the create form        |
| `GET /projects/:projectId/tasks/:taskId/mcp/tools`            | task `read`      | Advertised MCP tools (discovery)       |
| `POST /projects/:projectId/tasks/:taskId/mcp/tools/call`      | task `update`    | Dispatch an advertised MCP tool        |

Linked docs are stored per workspace under `project:<projectId>:task:<taskId>`.

### MCP tool discovery

Outline implements the tool-discovery convention used by
`@kaneo/mcp` fork (bakatrouble/kaneo) at task scope: `GET .../mcp/tools` advertises
`list_links`, `attach_link`, `detach_link`, `search_docs`,
`list_collections`, `preview_doc`, and `create_doc`; `POST .../mcp/tools/call`
with `{ "name", "arguments" }` dispatches them (same guards/storage/client as
the REST routes above) and returns `{ "result": ... }`. Through the bridge,
pass `path=/projects/<projectId>/tasks/<taskId>` to `list_plugin_tools` /
`plugin_tool_call` since the tools are nested under the task.
Create defaults: publish only when a collection is chosen (per-form pick, else
the `defaultCollectionId` setting); otherwise the doc is created as a draft,
because Outline requires a collection (or parent) to publish.

## Install in a Kaneo instance

Requires Kaneo `>=2.29.0 <3`.

1. Build the plugin:

   ```bash
   bun install
   bun run build
   ```

2. Make the package importable by your Kaneo instance (link the folder, e.g.
   as a `file:` dependency of the instance, or publish it to npm/your registry
   and install it there), then register it in `kaneo.config.ts`:

   ```ts
   import { defineConfig } from "@kaneo/config";
   import outlinePlugin from "kaneo-plugin-outline";

   export default defineConfig({
     plugins: [
       outlinePlugin({
         // Used when a workspace leaves its Outline URL setting blank.
         defaultBaseUrl: "https://app.getoutline.com", // Outline Cloud
         // defaultBaseUrl: "https://wiki.example.com", // self-hosted Outline
       }),
     ],
   });
   ```

3. Restart Kaneo, open **Settings → Workspace → Plugins**, enable **Outline**,
   and set:
   - **Outline URL** — `https://app.getoutline.com` for Outline Cloud, or your
     self-hosted base URL. Blank falls back to `defaultBaseUrl` above.
   - **Outline API token** — a token from Outline (Settings → API tokens). It
     is stored as a secret and only sent from the Kaneo server to Outline.
   - **Default collection ID** — optional; where new docs are created by
     default. The create form also lists collections to pick from.

4. Open a task: the **Outline** panel appears in the task detail. Search and
   link docs, preview them inline, or create a new doc from the task.

## Develop

```bash
bun install
bun run check        # typecheck + oxlint + oxfmt --check + bun test + build
bun run build:watch  # rebuild on change (restart the API after server changes)
bun test             # unit tests (Outline client, storage links, markdown)
```

`kaneo-plugin build` bundles `src/index.ts` + `src/server.ts` for Node into
`dist/`, bundles `src/web.tsx` with React/React Query left as shared imports,
writes `dist/index.d.ts` (options type inlined, no runtime deps for
operators), and checks the outputs.

To try it against a local Kaneo checkout, point Kaneo at an instance config
(`KANEO_CONFIG=/path/to/instance/kaneo.config.ts`) that imports this package
by path, following the upstream
[local development guide](https://kaneo.app/docs/core/plugins/writing-plugins#develop-locally).

## Vendored SDK

`@kaneo/plugin-sdk` is not published to npm yet (upstream `main`, Kaneo
2.50.0, Dec 2026). `vendor/kaneo-plugin-sdk-0.1.0.tgz` is packed from
`packages/plugin-sdk` in that checkout so `bun install` works today. To
rebuild it from a fresh Kaneo clone:

```bash
git clone https://github.com/usekaneo/kaneo.git
cd kaneo
pnpm install --filter @kaneo/plugin-sdk...
pnpm --filter @kaneo/plugin-sdk build
cd packages/plugin-sdk && npm pack --pack-destination /tmp/opencode-kaneo-sdk
# copy the tarball to vendor/ in this repo, then: bun install
```

(The clone uses pnpm because upstream's workspace build requires it; this
plugin itself is Bun-only.) Once the SDK is published, switch the dev
dependency to `"@kaneo/plugin-sdk": "^0.1.0"` and delete `vendor/`.

## Publish checklist

- No `dependencies` (everything is bundled by `kaneo-plugin build`).
- `bun run build && bun publish` (or `npm publish`).
- Keep the plugin ID (`kaneo-plugin-outline`, derived from the package name)
  stable — stored links are namespaced by it.
