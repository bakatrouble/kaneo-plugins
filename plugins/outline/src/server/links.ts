import type { PluginStorage } from "@kaneo/plugin-sdk/server";
import type { LinkedDoc } from "./outline-client.js";
import { linkedDocSchema, linksArraySchema } from "./schemas.js";

export type LinksStorage = Pick<
  PluginStorage,
  "get" | "set" | "delete" | "list"
>;

export function taskLinksKey(projectId: string, taskId: string): string {
  return `project:${projectId}:task:${taskId}`;
}

function projectPrefix(projectId: string): string {
  return `project:${projectId}:task:`;
}

export async function getLinks(
  storage: LinksStorage,
  projectId: string,
  taskId: string,
): Promise<LinkedDoc[]> {
  const raw = await storage.get(taskLinksKey(projectId, taskId));
  const parsed = linksArraySchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export async function addLink(
  storage: LinksStorage,
  projectId: string,
  taskId: string,
  doc: LinkedDoc,
): Promise<LinkedDoc[]> {
  const validated = linkedDocSchema.parse(doc);
  const existing = await getLinks(storage, projectId, taskId);
  const updated = [
    ...existing.filter((item) => item.id !== validated.id),
    validated,
  ];
  await storage.set(taskLinksKey(projectId, taskId), updated);
  return updated;
}

export async function removeLink(
  storage: LinksStorage,
  projectId: string,
  taskId: string,
  docId: string,
): Promise<LinkedDoc[]> {
  const existing = await getLinks(storage, projectId, taskId);
  const updated = existing.filter((item) => item.id !== docId);
  if (updated.length !== existing.length) {
    await storage.set(taskLinksKey(projectId, taskId), updated);
  }
  return updated;
}

export async function deleteLinks(
  storage: LinksStorage,
  projectId: string,
  taskId: string,
): Promise<void> {
  await storage.delete(taskLinksKey(projectId, taskId));
}

export async function moveTaskLinks(
  storage: LinksStorage,
  fromProjectId: string,
  toProjectId: string,
  taskId: string,
): Promise<void> {
  if (fromProjectId === toProjectId) return;
  const links = await getLinks(storage, fromProjectId, taskId);
  if (links.length === 0) return;
  const existing = await getLinks(storage, toProjectId, taskId);
  const merged = [
    ...existing.filter((item) => !links.some((link) => link.id === item.id)),
    ...links,
  ];
  await storage.set(taskLinksKey(toProjectId, taskId), merged);
  await storage.delete(taskLinksKey(fromProjectId, taskId));
}

export async function moveProjectLinks(
  fromStorage: LinksStorage,
  toStorage: LinksStorage,
  projectId: string,
): Promise<void> {
  const prefix = projectPrefix(projectId);
  const entries = await fromStorage.list({ prefix, limit: 1000 });
  for (const entry of entries) {
    const existing = await toStorage.get(entry.key);
    if (existing === undefined) {
      await toStorage.set(entry.key, entry.value);
    }
    await fromStorage.delete(entry.key);
  }
}
