import type { PluginOptions } from "@kaneo/plugin-sdk";
import type { ServerContext } from "@kaneo/plugin-sdk/server";
import type plugin from "../index.js";

export type Kaneo = ServerContext<PluginOptions<typeof plugin>, {}>;
