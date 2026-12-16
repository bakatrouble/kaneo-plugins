import { describe, expect, test } from "bun:test";
import { defaultState, parseStoredState, MAX_EVENTS } from "./state.js";
import {
  LeadOpsError,
  applyAppendEvent,
  applyDecisionAnswer,
  applyDecisionUpsert,
  applyDeleteSlice,
  applyGateUpdate,
  applyLaneUpsert,
  applyQueueReorder,
  applySliceAudit,
  applySliceUpsert,
} from "./transitions.js";

const NOW = "2026-12-16T00:00:00.000Z";

describe("slice upsert", () => {
  test("creates with queued default and event, updates status with event", () => {
    const state = defaultState("proj-1");
    applySliceUpsert(
      state,
      { id: "decomp:s1", title: "First slice", lane: "wt-1" },
      NOW,
    );
    expect(state.slices).toEqual([
      {
        id: "decomp:s1",
        title: "First slice",
        lane: "wt-1",
        status: "queued",
      },
    ]);
    expect(state.events.map((e) => e.type)).toEqual(["slice.created"]);

    applySliceUpsert(
      state,
      { id: "decomp:s1", status: "running", head: "abc123" },
      NOW,
    );
    expect(state.slices[0]).toMatchObject({
      status: "running",
      head: "abc123",
      title: "First slice",
    });
    expect(state.events.at(-1)).toMatchObject({
      type: "slice.status_changed",
      slice: "decomp:s1",
    });

    // No status change -> no new event.
    applySliceUpsert(state, { id: "decomp:s1", head: "def456" }, NOW);
    expect(state.events).toHaveLength(2);
  });
});

describe("slice audit", () => {
  test("pass sets audited-pass and audit record; fail sets audited-fail", () => {
    const state = defaultState("proj-1");
    applySliceUpsert(state, { id: "s1", title: "S1" }, NOW);
    applySliceAudit(
      state,
      "s1",
      {
        verdict: "pass",
        tests: 1051,
        scope: ["asc-frontend"],
        evidence: ["clean-package rerun"],
      },
      NOW,
    );
    expect(state.slices[0]!.status).toBe("audited-pass");
    expect(state.slices[0]!.audit).toMatchObject({
      verdict: "pass",
      tests: 1051,
      at: NOW,
    });
    expect(state.events.at(-1)).toMatchObject({ type: "slice.audited" });
    expect(state.events.at(-1)!.summary).toContain("1051 tests");

    applySliceAudit(state, "s1", { verdict: "fail" }, NOW);
    expect(state.slices[0]!.status).toBe("audited-fail");
    // Previous audit fields are retained unless overwritten.
    expect(state.slices[0]!.audit!.tests).toBe(1051);
  });

  test("unknown slice is a 404 LeadOpsError", () => {
    const state = defaultState("proj-1");
    expect(() =>
      applySliceAudit(state, "nope", { verdict: "pass" }, NOW),
    ).toThrow(LeadOpsError);
  });
});

describe("gates", () => {
  test("upserts by slice, merges stages, events only on change", () => {
    const state = defaultState("proj-1");
    applyGateUpdate(
      state,
      { slice: "s1", filter: "full", stages: { fmt: 0, clippy: 1 } },
      NOW,
    );
    expect(state.gates).toHaveLength(1);
    expect(state.events.at(-1)!.type).toBe("gate.updated");

    applyGateUpdate(
      state,
      { slice: "s1", stages: { clippy: 0, nextest: null } },
      NOW,
    );
    expect(state.gates[0]!.stages).toEqual({
      fmt: 0,
      clippy: 0,
      nextest: null,
    });
    expect(state.gates[0]!.filter).toBe("full");
    const eventCount = state.events.length;

    // Identical stages -> no event.
    applyGateUpdate(state, { slice: "s1", stages: { fmt: 0 } }, NOW);
    expect(state.events).toHaveLength(eventCount);

    applyGateUpdate(state, { slice: "s2", stages: {} }, NOW);
    expect(state.gates).toHaveLength(2);
  });
});

describe("queue", () => {
  test("dedupes, reorders, events on change only", () => {
    const state = defaultState("proj-1");
    applyQueueReorder(state, ["a", "b", "a"], NOW);
    expect(state.queue).toEqual(["a", "b"]);
    expect(state.events.at(-1)!.type).toBe("queue.reordered");

    applyQueueReorder(state, ["a", "b"], NOW);
    expect(state.events).toHaveLength(1);
  });
});

describe("decisions", () => {
  test("upsert creates pending; answer validates option and once-only", () => {
    const state = defaultState("proj-1");
    applyDecisionUpsert(
      state,
      {
        id: "flex74-benchmark",
        question: "Wire real timings?",
        options: ["Wire real timings", "Keep inert (synthetic 0ms)"],
        recommended: "Wire real timings",
      },
      NOW,
    );
    expect(state.decisions[0]).toMatchObject({ status: "pending" });

    expect(() =>
      applyDecisionAnswer(state, "flex74-benchmark", "Maybe", NOW),
    ).toThrow(LeadOpsError);

    applyDecisionAnswer(state, "flex74-benchmark", "Wire real timings", NOW);
    expect(state.decisions[0]).toMatchObject({
      status: "answered",
      answer: "Wire real timings",
      answeredAt: NOW,
    });

    expect(() =>
      applyDecisionAnswer(
        state,
        "flex74-benchmark",
        "Keep inert (synthetic 0ms)",
        NOW,
      ),
    ).toThrow(LeadOpsError);

    expect(() => applyDecisionAnswer(state, "missing", "x", NOW)).toThrow(
      LeadOpsError,
    );
  });
});

describe("lanes, delete, events cap", () => {
  test("lane upsert defaults status running and tracks changes", () => {
    const state = defaultState("proj-1");
    applyLaneUpsert(
      state,
      { id: "wt-1", task: "FLEX-157", worktree: "~/tmp/wt-1" },
      NOW,
    );
    expect(state.lanes[0]).toMatchObject({ status: "running" });
    applyLaneUpsert(state, { id: "wt-1", status: "idle" }, NOW);
    expect(state.lanes[0]!.status).toBe("idle");
    expect(state.events.at(-1)!.type).toBe("lane.status_changed");
  });

  test("delete slice removes slice and its gates", () => {
    const state = defaultState("proj-1");
    applySliceUpsert(state, { id: "s1" }, NOW);
    applyGateUpdate(state, { slice: "s1", stages: { fmt: 0 } }, NOW);
    applyDeleteSlice(state, "s1", NOW);
    expect(state.slices).toEqual([]);
    expect(state.gates).toEqual([]);
    expect(() => applyDeleteSlice(state, "s1", NOW)).toThrow(LeadOpsError);
  });

  test("events are capped at MAX_EVENTS, oldest dropped", () => {
    const state = defaultState("proj-1");
    for (let i = 0; i < MAX_EVENTS + 5; i++) {
      applyAppendEvent(state, { type: "manual", summary: `e${i}` }, NOW);
    }
    expect(state.events).toHaveLength(MAX_EVENTS);
    expect(state.events[0]!.summary).toBe("e5");
  });
});

describe("parseStoredState", () => {
  test("falls back to default on garbage, round-trips valid state", () => {
    expect(parseStoredState("p1", { nope: true }).project).toBe("p1");
    expect(parseStoredState("p1", undefined).version).toBe(1);

    const state = defaultState("proj-1");
    applySliceUpsert(state, { id: "s1", title: "S1" }, NOW);
    const roundTripped = parseStoredState("proj-1", structuredClone(state));
    expect(roundTripped.slices).toEqual(state.slices);
  });
});
