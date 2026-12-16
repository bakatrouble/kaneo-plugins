function enc(value: string): string {
  return encodeURIComponent(value);
}

export function taskLinksPath(projectId: string, taskId: string): string {
  return `/projects/${enc(projectId)}/tasks/${enc(taskId)}/links`;
}

export function taskLinkPath(
  projectId: string,
  taskId: string,
  docId: string,
): string {
  return `${taskLinksPath(projectId, taskId)}/${enc(docId)}`;
}

export function taskPreviewPath(
  projectId: string,
  taskId: string,
  docId: string,
): string {
  return `${taskLinkPath(projectId, taskId, docId)}/preview`;
}

export function taskDocumentsPath(projectId: string, taskId: string): string {
  return `/projects/${enc(projectId)}/tasks/${enc(taskId)}/documents`;
}

export function searchPath(workspaceId: string): string {
  return `/workspaces/${enc(workspaceId)}/search`;
}

export function collectionsPath(workspaceId: string): string {
  return `/workspaces/${enc(workspaceId)}/collections`;
}
