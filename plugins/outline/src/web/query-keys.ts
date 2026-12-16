const root = ["plugin", "kaneo-plugin-outline"] as const;

export function linksKey(projectId: string, taskId: string) {
  return [...root, "links", projectId, taskId] as const;
}

export function previewKey(
  projectId: string,
  taskId: string,
  docId: string | null,
) {
  return [...root, "preview", projectId, taskId, docId] as const;
}

export function collectionsKey(workspaceId: string) {
  return [...root, "collections", workspaceId] as const;
}
