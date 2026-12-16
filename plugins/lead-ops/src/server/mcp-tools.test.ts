import { describe, expect, test } from "bun:test";
import { LEAD_OPS_TOOL_DEFINITIONS, callLeadOpsTool } from "./mcp-tools.js";
import type { StateStorage } from "./store.js";
import { LeadOpsError } from "./transitions.js";

function fakeStorage(): StateStorage & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async get<T>(key: string) {
      return data.get(key) as T | undefined;
    },
    async set(key: string, value: unknown) {
      data.set(key, structuredClone(value));
    },
    async delete(key: string) {
      data.delete(key);
    },
  };
}

describe("LEAD_OPS_TOOL_DEFINITIONS", () => {
  test("advertises the write tools with object schemas", () => {
    const names = LEAD_OPS_TOOL_DEFINITIONS.map((tool) => tool.name);
    expect(names).toContain("get_state");
    expect(names).toContain("upsert_slice");
    expect(names).toContain("audit_slice");
    expect(names).toContain("answer_decision");
    for (const tool of LEAD_OPS_TOOL_DEFINITIONS) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.description.length).toBeGreaterThan(10);
    }
  });
});

describe("callLeadOpsTool", () => {
  test("get_state returns the default empty state", async () => {
    const storage = fakeStorage();
    const state = await callLeadOpsTool("get_state", {}, storage, "p1");
    expect(state).toMatchObject({ version: 1, project: "p1", slices: [] });
  });

  test("upsert_slice then audit_slice drives transitions + events", async () => {
    const storage = fakeStorage();
    await callLeadOpsTool(
      "upsert_slice",
      { id: "s1", title: "Slice 1", status: "lane-complete" },
      storage,
      "p1",
    );
    const state = await callLeadOpsTool(
      "audit_slice",
      { sliceId: "s1", verdict: "pass", tests: 42, evidence: ["rerun"] },
      storage,
      "p1",
    );
    expect(state.slices[0]).toMatchObject({
      id: "s1",
      status: "audited-pass",
      audit: { verdict: "pass", tests: 42 },
    });
    expect(state.events.map((e) => e.type)).toEqual([
      "slice.created",
      "slice.audited",
    ]);
  });

  test("unknown tool and invalid args are LeadOpsError 400", async () => {
    const storage = fakeStorage();
    const unknown = await callLeadOpsTool("nope", {}, storage, "p1").catch(
      (caught: unknown) => caught,
    );
    expect(unknown).toBeInstanceOf(LeadOpsError);
    expect((unknown as LeadOpsError).status).toBe(400);

    const invalid = await callLeadOpsTool(
      "audit_slice",
      { sliceId: "s1" },
      storage,
      "p1",
    ).catch((caught: unknown) => caught);
    expect(invalid).toBeInstanceOf(LeadOpsError);
  });
});
