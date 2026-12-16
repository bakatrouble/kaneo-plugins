import type { Kaneo } from "./context.js";
import { deleteLinks, moveProjectLinks, moveTaskLinks } from "./links.js";

export function registerEvents(kaneo: Kaneo) {
  kaneo.on("task.deleted", async (event) => {
    await deleteLinks(
      kaneo.storage(event.workspaceId),
      event.projectId,
      event.taskId,
    );
  });

  kaneo.on("task.moved", async (event) => {
    await moveTaskLinks(
      kaneo.storage(event.workspaceId),
      event.fromProjectId,
      event.toProjectId,
      event.taskId,
    );
  });

  kaneo.on("project.moved", async (event) => {
    await moveProjectLinks(
      kaneo.storage(event.fromWorkspaceId),
      kaneo.storage(event.toWorkspaceId),
      event.projectId,
    );
  });
}
