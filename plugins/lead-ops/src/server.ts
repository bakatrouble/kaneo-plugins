import { defineServer } from "@kaneo/plugin-sdk/server";
import { registerEvents } from "./server/events.js";
import { registerRoutes } from "./server/routes.js";

export default defineServer({
  setup(kaneo) {
    registerRoutes(kaneo);
    registerEvents(kaneo);
    kaneo.log.info("Lead Ops plugin ready");
  },
});
