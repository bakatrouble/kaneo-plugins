import { z } from "zod";
import {
  auditBodySchema,
  decisionAnswerSchema,
  decisionUpsertSchema,
  gateSchema,
  laneSchema,
  manualEventSchema,
  queueBodySchema,
  setMasterHeadSchema,
  sliceSchema,
} from "./schemas.js";
import type { LeadOpsState } from "./state.js";
import { getState, updateState, type StateStorage } from "./store.js";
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

export type AdvertisedTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

const objectSchema = (
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> => ({
  type: "object",
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: false,
});

const stringProp = { type: "string" };

export const LEAD_OPS_TOOL_DEFINITIONS: AdvertisedTool[] = [
  {
    name: "get_state",
    description: "Get the full Lead Ops state document for this project.",
    inputSchema: objectSchema({}),
  },
  {
    name: "upsert_slice",
    description:
      "Create or update a slice. Status changes (e.g. running, lane-complete, gating, merged) emit a status_changed event.",
    inputSchema: objectSchema(
      {
        id: stringProp,
        lane: stringProp,
        seq: { type: "integer", minimum: 0 },
        title: stringProp,
        head: stringProp,
        base: stringProp,
        status: stringProp,
        links: { type: "object" },
      },
      ["id"],
    ),
  },
  {
    name: "audit_slice",
    description:
      "Record an audit verdict for a slice; sets status audited-pass/audited-fail and emits slice.audited.",
    inputSchema: objectSchema(
      {
        sliceId: stringProp,
        verdict: { type: "string", enum: ["pass", "fail"] },
        tests: { type: "integer", minimum: 0 },
        scope: { type: "array", items: stringProp },
        evidence: { type: "array", items: stringProp },
      },
      ["sliceId", "verdict"],
    ),
  },
  {
    name: "delete_slice",
    description: "Delete a slice and its gates.",
    inputSchema: objectSchema({ sliceId: stringProp }, ["sliceId"]),
  },
  {
    name: "upsert_lane",
    description: "Create or update a lane (worktree/session executing slices).",
    inputSchema: objectSchema(
      {
        id: stringProp,
        task: stringProp,
        sessionId: stringProp,
        worktree: stringProp,
        branch: stringProp,
        status: stringProp,
        currentSlice: stringProp,
      },
      ["id"],
    ),
  },
  {
    name: "update_gate",
    description:
      "Merge gate stages for a slice (stage values are failure counts, null = not run). Emits gate.updated only when a stage changes.",
    inputSchema: objectSchema(
      {
        slice: stringProp,
        head: stringProp,
        filter: stringProp,
        stages: { type: "object" },
      },
      ["slice", "stages"],
    ),
  },
  {
    name: "set_queue",
    description: "Replace the ordered queue of upcoming slice ids.",
    inputSchema: objectSchema({ queue: { type: "array", items: stringProp } }, [
      "queue",
    ]),
  },
  {
    name: "set_master_head",
    description: "Record the current master head commit.",
    inputSchema: objectSchema({ masterHead: stringProp }, ["masterHead"]),
  },
  {
    name: "upsert_decision",
    description: "Create or update a pending decision question with options.",
    inputSchema: objectSchema(
      {
        id: stringProp,
        question: stringProp,
        options: { type: "array", items: stringProp },
        recommended: stringProp,
      },
      ["id", "question", "options"],
    ),
  },
  {
    name: "answer_decision",
    description: "Answer a pending decision (must be one of its options).",
    inputSchema: objectSchema({ decisionId: stringProp, answer: stringProp }, [
      "decisionId",
      "answer",
    ]),
  },
  {
    name: "append_event",
    description: "Append a manual activity event to the log.",
    inputSchema: objectSchema(
      {
        type: stringProp,
        summary: stringProp,
        slice: stringProp,
      },
      ["type", "summary"],
    ),
  },
];

function parseToolArgs<T>(schema: z.ZodType<T>, args: unknown): T {
  const parsed = schema.safeParse(args ?? {});
  if (!parsed.success) {
    throw new LeadOpsError(
      `Invalid tool arguments: ${z.prettifyError(parsed.error)}`,
      400,
      "invalid",
    );
  }
  return parsed.data;
}

const auditSliceArgs = auditBodySchema.extend({
  sliceId: z.string().trim().min(1),
});
const deleteSliceArgs = z.object({
  sliceId: z.string().trim().min(1),
});
const answerDecisionArgs = decisionAnswerSchema.extend({
  decisionId: z.string().trim().min(1),
});

export async function callLeadOpsTool(
  name: string,
  args: unknown,
  storage: StateStorage,
  projectId: string,
): Promise<LeadOpsState> {
  const now = () => new Date().toISOString();
  switch (name) {
    case "get_state":
      return getState(storage, projectId);
    case "upsert_slice": {
      const body = parseToolArgs(sliceSchema, args);
      return updateState(storage, projectId, now(), (draft) =>
        applySliceUpsert(draft, body, now()),
      );
    }
    case "audit_slice": {
      const body = parseToolArgs(auditSliceArgs, args);
      const { sliceId, ...audit } = body;
      return updateState(storage, projectId, now(), (draft) =>
        applySliceAudit(draft, sliceId, audit, now()),
      );
    }
    case "delete_slice": {
      const body = parseToolArgs(deleteSliceArgs, args);
      return updateState(storage, projectId, now(), (draft) =>
        applyDeleteSlice(draft, body.sliceId, now()),
      );
    }
    case "upsert_lane": {
      const body = parseToolArgs(laneSchema, args);
      return updateState(storage, projectId, now(), (draft) =>
        applyLaneUpsert(draft, body, now()),
      );
    }
    case "update_gate": {
      const body = parseToolArgs(gateSchema, args);
      return updateState(storage, projectId, now(), (draft) =>
        applyGateUpdate(draft, body, now()),
      );
    }
    case "set_queue": {
      const body = parseToolArgs(queueBodySchema, args);
      return updateState(storage, projectId, now(), (draft) =>
        applyQueueReorder(draft, body.queue, now()),
      );
    }
    case "set_master_head": {
      const body = parseToolArgs(setMasterHeadSchema, args);
      return updateState(storage, projectId, now(), (draft) => {
        draft.masterHead = body.masterHead;
      });
    }
    case "upsert_decision": {
      const body = parseToolArgs(decisionUpsertSchema, args);
      return updateState(storage, projectId, now(), (draft) =>
        applyDecisionUpsert(draft, body, now()),
      );
    }
    case "answer_decision": {
      const body = parseToolArgs(answerDecisionArgs, args);
      const { decisionId, answer } = body;
      return updateState(storage, projectId, now(), (draft) =>
        applyDecisionAnswer(draft, decisionId, answer, now()),
      );
    }
    case "append_event": {
      const body = parseToolArgs(manualEventSchema, args);
      return updateState(storage, projectId, now(), (draft) =>
        applyAppendEvent(draft, body, now()),
      );
    }
    default:
      throw new LeadOpsError(`Unknown tool: ${name}`, 400, "invalid");
  }
}
