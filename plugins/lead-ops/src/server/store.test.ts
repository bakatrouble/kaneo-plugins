import { describe, expect, test } from "bun:test";
import {
  getState,
  moveProjectState,
  projectStateKey,
  putState,
  updateState,
  type StateStorage,
} from "./store.js";
import { applySliceUpsert } from "./transitions.js";

function fakeStorage(initial: Record<string, unknown> = {}): StateStorage & {
  data: Map<string, unknown>;
} {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    async get<T>(key: string) {
      return data.get(key) as T | undefined;
    },
    async set(key: string, value: unknown) {
      data.set(key, value);
    },
    async delete(key: string) {
      data.delete(key);
    },
  };
}

const NOW = "2026-12-16T00:00:00.000Z";

describe("store", () => {
  test("key is namespaced by project", () => {
    expect(projectStateKey("p1")).toBe("project:p1:state");
  });

  test("getState returns default when empty, updateState persists + stamps", async () => {
    const storage = fakeStorage();
    expect((await getState(storage, "p1")).slices).toEqual([]);

    const state = await updateState(storage, "p1", NOW, (draft) => {
      applySliceUpsert(draft, { id: "s1" }, NOW);
    });
    expect(state.updatedAt).toBe(NOW);
    expect(storage.data.get(projectStateKey("p1"))).toMatchObject({
      updatedAt: NOW,
    });

    const reloaded = await getState(storage, "p1");
    expect(reloaded.slices.map((s) => s.id)).toEqual(["s1"]);
  });

  test("moveProjectState carries state to the new workspace storage", async () => {
    const from = fakeStorage({
      [projectStateKey("p1")]: { version: 1, project: "p1" },
    });
    const to = fakeStorage();
    await moveProjectState(from, to, "p1");
    expect(to.data.has(projectStateKey("p1"))).toBe(true);
    expect(from.data.has(projectStateKey("p1"))).toBe(false);
  });

  test("putState overwrites the whole document (bootstrap path)", async () => {
    const storage = fakeStorage();
    const state = await putState(
      storage,
      "p1",
      {
        version: 1,
        project: "flex-sdk-rs",
        queue: ["a"],
        lanes: [],
        slices: [],
        gates: [],
        decisions: [],
        events: [],
      },
      NOW,
    );
    expect(state.project).toBe("flex-sdk-rs");
    expect(state.updatedAt).toBe(NOW);
  });
});
