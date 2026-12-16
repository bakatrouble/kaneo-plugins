# kaneo-plugins

Community plugins for [Kaneo](https://kaneo.app), built with
[`@kaneo/plugin-sdk`](https://kaneo.app/docs/core/plugins/writing-plugins)
(plugin API v1). Each plugin is a self-contained npm package in its own
folder; they share one vendored SDK tarball (the SDK is not published to npm
yet — see `vendor/` notes in the plugin READMEs).

| Plugin         | Folder                                     | What it does                                                                                                                                                                                                        |
| -------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Outline**    | [`plugins/outline`](plugins/outline)       | Link Outline documents to tasks: wiki search from the task panel, inline previews, create a doc from a task. API token stays server-side.                                                                           |
| **Lead Ops**   | [`plugins/lead-ops`](plugins/lead-ops)     | Per-project panel with structured lead state — slices/audits, lanes, gate stages, queue, decisions — stored in plugin storage, with a full history view.                                                            |
| **MCP Bridge** | [`plugins/mcp-bridge`](plugins/mcp-bridge) | MCP-over-HTTP endpoint (`POST /api/plugins/kaneo-plugin-mcp-bridge/mcp`): `@kaneo/mcp`-mirroring core tools plus `list_plugins` and generic `plugin_request` / discovery tools so MCP clients can drive any plugin. |

Lead Ops and Outline both implement the MCP tool-discovery convention
(`GET …/mcp/tools`, `POST …/mcp/tools/call`) that the bridge consumes.

## Install

Requires a Kaneo build containing the plugin loader. As of Dec 2026 that is
**not** in the published `2.50.0` / `2.53.0` images — it ships in main-based
builds such as `ghcr.io/usekaneo/kaneo:nightly-20261215`. Per-plugin details
are in each plugin's README; the short version:

```bash
# in the plugin folder you want
bun install
bun run build
bun pm pack        # → kaneo-plugin-<name>-<version>.tgz
```

(or download the tarball from the matching GitHub release), then in your
Kaneo plugin project folder beside the deployment:

```bash
bun add ./kaneo-plugin-<name>-<version>.tgz
```

```js
// kaneo.config.mjs (plain default export; @kaneo/config is not on npm yet)
import outlinePlugin from "kaneo-plugin-outline";
import leadOpsPlugin from "kaneo-plugin-lead-ops";
import mcpBridge from "kaneo-plugin-mcp-bridge";

export default {
  plugins: [
    outlinePlugin({ defaultBaseUrl: "https://app.getoutline.com" }),
    leadOpsPlugin(),
    mcpBridge(),
  ],
};
```

Mount the project at `/kaneo:ro` on the `kaneo` service, restart, and enable
each plugin per workspace under Settings → Workspace → Plugins.

## Develop

Each plugin builds/tests independently (Bun + oxlint + oxfmt; no workspace
hoisting — install per plugin folder):

```bash
bun run --cwd plugins/outline check     # typecheck + lint + format + test + build
bun run --cwd plugins/lead-ops check
bun run --cwd plugins/mcp-bridge check
bun run check                           # all three, from the repo root
```

## Releases

One GitHub repo, per-plugin release tags: `outline-v<version>`,
`lead-ops-v<version>`, `mcp-bridge-v<version>`, each with the plugin tarball
attached. Pack from the plugin folder with `bun pm pack` (the `files: ["dist"]`
field keeps tarballs to the built output).

## License

MIT — see [LICENSE](LICENSE).
