import type { PluginStorage } from "@kaneo/plugin-sdk/server";
import { defaultState, parseStoredState, type LeadOpsState } from "./state.js";

export type StateStorage = Pick<PluginStorage, "get" | "set" | "delete">;

export function projectStateKey(projectId: string): string {
  return `project:${projectId}:state`;
}

export async function getState(
  storage: StateStorage,
  projectId: string,
): Promise<LeadOpsState> {
  const raw = await storage.get(projectStateKey(projectId));
  return parseStoredState(projectId, raw);
}

export async function putState(
  storage: StateStorage,
  projectId: string,
  state: LeadOpsState,
  now: string,
): Promise<LeadOpsState> {
  state.updatedAt = now;
  await storage.set(projectStateKey(projectId), state);
  return state;
}

export async function updateState(
  storage: StateStorage,
  projectId: string,
  now: string,
  apply: (state: LeadOpsState) => void,
): Promise<LeadOpsState> {
  const state = await getState(storage, projectId);
  apply(state);
  return putState(storage, projectId, state, now);
}

export async function moveProjectState(
  fromStorage: StateStorage,
  toStorage: StateStorage,
  projectId: string,
): Promise<void> {
  const key = projectStateKey(projectId);
  const existing = await toStorage.get(key);
  const value = await fromStorage.get(key);
  if (value !== undefined && existing === undefined) {
    await toStorage.set(key, value);
  }
  if (value !== undefined) {
    await fromStorage.delete(key);
  }
}

export function newState(projectId: string): LeadOpsState {
  return defaultState(projectId);
}
