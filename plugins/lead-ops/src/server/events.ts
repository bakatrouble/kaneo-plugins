import type { Kaneo } from "./context.js";
import { moveProjectState } from "./store.js";

export function registerEvents(kaneo: Kaneo) {
  kaneo.on("project.moved", async (event) => {
    await moveProjectState(
      kaneo.storage(event.fromWorkspaceId),
      kaneo.storage(event.toWorkspaceId),
      event.projectId,
    );
  });
}
