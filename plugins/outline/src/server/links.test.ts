import { describe, expect, test } from "bun:test";
import type { StorageEntry } from "@kaneo/plugin-sdk/server";
import {
  addLink,
  deleteLinks,
  getLinks,
  moveProjectLinks,
  moveTaskLinks,
  removeLink,
  taskLinksKey,
  type LinksStorage,
} from "./links.js";

function fakeStorage(initial: Record<string, unknown> = {}): LinksStorage & {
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
    async list<T = unknown>(options?: { prefix?: string; limit?: number }) {
      const entries: StorageEntry<T>[] = [];
      for (const [key, value] of data) {
        if (options?.prefix && !key.startsWith(options.prefix)) continue;
        entries.push({
          key,
          value: value as T,
          updatedAt: new Date(0).toISOString(),
        });
        if (entries.length >= (options?.limit ?? 1000)) break;
      }
      return entries;
    },
  };
}

const docA = { id: "a", title: "A", url: "https://wiki.example.com/doc/a" };
const docB = { id: "b", title: "B", url: "https://wiki.example.com/doc/b" };

describe("links storage", () => {
  test("keys are namespaced by project and task", () => {
    expect(taskLinksKey("p1", "t1")).toBe("project:p1:task:t1");
  });

  test("addLink dedupes by id and replaces the title", async () => {
    const storage = fakeStorage();
    await addLink(storage, "p1", "t1", docA);
    const updated = await addLink(storage, "p1", "t1", {
      ...docA,
      title: "A2",
    });
    expect(updated).toEqual([{ ...docA, title: "A2" }]);
  });

  test("removeLink and deleteLinks", async () => {
    const storage = fakeStorage({
      [taskLinksKey("p1", "t1")]: [docA, docB],
    });
    expect(await removeLink(storage, "p1", "t1", "a")).toEqual([docB]);
    await deleteLinks(storage, "p1", "t1");
    expect(await getLinks(storage, "p1", "t1")).toEqual([]);
  });

  test("getLinks tolerates corrupt stored values", async () => {
    const storage = fakeStorage({ [taskLinksKey("p1", "t1")]: { nope: 1 } });
    expect(await getLinks(storage, "p1", "t1")).toEqual([]);
  });

  test("moveTaskLinks carries links to the new project", async () => {
    const storage = fakeStorage({
      [taskLinksKey("p1", "t1")]: [docA],
      [taskLinksKey("p2", "t1")]: [docB],
    });
    await moveTaskLinks(storage, "p1", "p2", "t1");
    expect(await getLinks(storage, "p1", "t1")).toEqual([]);
    expect(await getLinks(storage, "p2", "t1")).toEqual([docB, docA]);
  });

  test("moveProjectLinks moves only that project's keys", async () => {
    const from = fakeStorage({
      [taskLinksKey("p1", "t1")]: [docA],
      [taskLinksKey("p2", "t2")]: [docB],
    });
    const to = fakeStorage();
    await moveProjectLinks(from, to, "p1");
    expect(await getLinks(to, "p1", "t1")).toEqual([docA]);
    expect(await getLinks(from, "p2", "t2")).toEqual([docB]);
    expect(await getLinks(from, "p1", "t1")).toEqual([]);
  });
});
