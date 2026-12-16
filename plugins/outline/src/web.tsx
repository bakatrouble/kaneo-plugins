import { defineWeb } from "@kaneo/plugin-sdk/web";
import { OutlinePanel } from "./web/outline-panel.js";
import { translations } from "./web/translations.js";
import "./web.css";

export default defineWeb({
  taskPanels: [
    {
      id: "docs",
      title: "panel.title",
      component: OutlinePanel,
    },
  ],
  translations,
});
