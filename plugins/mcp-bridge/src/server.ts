import { defineServer } from "@kaneo/plugin-sdk/server";
import plugin from "./index.js";
import { registerRoutes } from "./server/routes.js";

export default defineServer(plugin, {
  setup(kaneo) {
    registerRoutes(kaneo);
    kaneo.log.info("MCP Bridge ready at POST /api/plugins/<id>/mcp");
  },
});
