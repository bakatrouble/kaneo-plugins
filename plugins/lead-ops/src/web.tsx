import { defineWeb } from "@kaneo/plugin-sdk/web";
import { translations } from "./web/translations.js";
import { HistoryView } from "./web/history-view.js";
import { LeadOpsView } from "./web/lead-ops-view.js";
import "./web.css";

export default defineWeb({
  projectViews: [
    {
      id: "lead-ops",
      title: "view.title",
      component: LeadOpsView,
    },
    {
      id: "history",
      title: "history.title",
      component: HistoryView,
    },
  ],
  translations,
});
