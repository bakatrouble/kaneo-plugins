import { describe, expect, test } from "bun:test";
import {
  countByCategory,
  eventCategory,
  filterEvents,
} from "./history-filter.js";
import type { LeadEvent } from "./types.js";

const events: LeadEvent[] = [
  {
    at: "2026-12-16T00:00:00Z",
    type: "slice.created",
    slice: "s1",
    summary: "s1 First",
  },
  {
    at: "2026-12-16T00:01:00Z",
    type: "slice.audited",
    slice: "s1",
    summary: "s1 pass · 42 tests",
  },
  {
    at: "2026-12-16T00:02:00Z",
    type: "gate.updated",
    slice: "s1",
    summary: "s1: fmt=0",
  },
  {
    at: "2026-12-16T00:03:00Z",
    type: "decision.answered",
    summary: "d1: Wire real timings",
  },
  {
    at: "2026-12-16T00:04:00Z",
    type: "lane.created",
    summary: "wt-1 FLEX-157",
  },
  { at: "2026-12-16T00:05:00Z", type: "queue.reordered", summary: "a, b" },
  { at: "2026-12-16T00:06:00Z", type: "manual.thing", summary: "hello" },
];

describe("eventCategory", () => {
  test("maps type prefixes", () => {
    expect(eventCategory(events[0]!)).toBe("slices");
    expect(eventCategory(events[2]!)).toBe("gates");
    expect(eventCategory(events[3]!)).toBe("decisions");
    expect(eventCategory(events[4]!)).toBe("lanes");
    expect(eventCategory(events[5]!)).toBe("queue");
    expect(eventCategory(events[6]!)).toBe("other");
  });
});

describe("filterEvents", () => {
  test("filters by category", () => {
    const result = filterEvents(events, {
      category: "slices",
      query: "",
      slice: null,
    });
    expect(result.map((e) => e.type)).toEqual([
      "slice.created",
      "slice.audited",
    ]);
  });

  test("filters by slice and by free-text query", () => {
    expect(
      filterEvents(events, { category: "all", query: "", slice: "s1" }),
    ).toHaveLength(3);
    expect(
      filterEvents(events, { category: "all", query: "42 TESTS", slice: null }),
    ).toEqual([events[1]!]);
    expect(
      filterEvents(events, { category: "gates", query: "fmt", slice: null }),
    ).toEqual([events[2]!]);
    expect(
      filterEvents(events, { category: "all", query: "zzz", slice: null }),
    ).toEqual([]);
  });
});

describe("countByCategory", () => {
  test("counts each category", () => {
    expect(countByCategory(events)).toEqual({
      slices: 2,
      gates: 1,
      decisions: 1,
      lanes: 1,
      queue: 1,
      other: 1,
    });
  });
});
