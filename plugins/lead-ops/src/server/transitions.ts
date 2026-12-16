import {
  MAX_EVENTS,
  type Gate,
  type Lane,
  type LeadEvent,
  type LeadOpsState,
  type Slice,
} from "./state.js";

export type LeadOpsErrorCode = "not_found" | "conflict" | "invalid";

export class LeadOpsError extends Error {
  readonly status: number;
  readonly code: LeadOpsErrorCode;

  constructor(message: string, status: number, code: LeadOpsErrorCode) {
    super(message);
    this.name = "LeadOpsError";
    this.status = status;
    this.code = code;
  }
}

function pushEvent(
  state: LeadOpsState,
  event: Omit<LeadEvent, "at"> & { at?: string },
  now: string,
): void {
  state.events.push({ at: event.at ?? now, ...event });
  if (state.events.length > MAX_EVENTS) {
    state.events.splice(0, state.events.length - MAX_EVENTS);
  }
}

function definedFields<T extends object>(input: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

export function applyLaneUpsert(
  state: LeadOpsState,
  input: Lane,
  now: string,
): void {
  const index = state.lanes.findIndex((lane) => lane.id === input.id);
  if (index === -1) {
    state.lanes.push({ ...input, status: input.status ?? "running" });
    pushEvent(
      state,
      {
        type: "lane.created",
        summary: `${input.id} ${input.task ?? ""}`.trim(),
      },
      now,
    );
    return;
  }
  const existing = state.lanes[index]!;
  const previousStatus = existing.status;
  Object.assign(existing, definedFields(input));
  if (input.status !== undefined && input.status !== previousStatus) {
    pushEvent(
      state,
      {
        type: "lane.status_changed",
        summary: `${input.id}: ${previousStatus ?? "—"} → ${input.status}`,
      },
      now,
    );
  }
}

export function applySliceUpsert(
  state: LeadOpsState,
  input: Slice,
  now: string,
): void {
  const index = state.slices.findIndex((slice) => slice.id === input.id);
  if (index === -1) {
    const slice: Slice = {
      ...input,
      title: input.title ?? input.id,
      status: input.status ?? "queued",
    };
    state.slices.push(slice);
    pushEvent(
      state,
      {
        type: "slice.created",
        slice: slice.id,
        summary: `${slice.id} ${slice.title}`.trim(),
      },
      now,
    );
    return;
  }
  const existing = state.slices[index]!;
  const previousStatus = existing.status;
  Object.assign(existing, definedFields(input));
  if (input.status !== undefined && input.status !== previousStatus) {
    pushEvent(
      state,
      {
        type: "slice.status_changed",
        slice: input.id,
        summary: `${input.id}: ${previousStatus ?? "—"} → ${input.status}`,
      },
      now,
    );
  }
}

export type AuditInput = {
  verdict: "pass" | "fail";
  tests?: number;
  scope?: string[];
  evidence?: string[];
  at?: string;
};

export function applySliceAudit(
  state: LeadOpsState,
  sliceId: string,
  auditInput: AuditInput,
  now: string,
): void {
  const slice = state.slices.find((item) => item.id === sliceId);
  if (!slice) {
    throw new LeadOpsError(`Slice ${sliceId} not found.`, 404, "not_found");
  }
  const previousStatus = slice.status;
  slice.audit = {
    scope: [],
    evidence: [],
    ...slice.audit,
    ...definedFields(auditInput),
    at: auditInput.at ?? now,
  };
  slice.status =
    auditInput.verdict === "pass" ? "audited-pass" : "audited-fail";
  const detail = [
    auditInput.tests !== undefined ? `${auditInput.tests} tests` : null,
    auditInput.evidence?.[0] ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
  pushEvent(
    state,
    {
      type: "slice.audited",
      slice: sliceId,
      summary: `${sliceId} ${auditInput.verdict}${detail ? ` · ${detail}` : ""} (${previousStatus ?? "—"} → ${slice.status})`,
    },
    now,
  );
}

export function applyGateUpdate(
  state: LeadOpsState,
  input: Gate,
  now: string,
): void {
  const existing = state.gates.find((gate) => gate.slice === input.slice);
  if (!existing) {
    state.gates.push({ ...input, stages: { ...input.stages } });
    pushEvent(
      state,
      {
        type: "gate.updated",
        slice: input.slice,
        summary: `${input.slice}: ${stageSummary(input.stages)}`,
      },
      now,
    );
    return;
  }
  const changed: string[] = [];
  for (const [key, value] of Object.entries(input.stages)) {
    if (existing.stages[key] !== value) {
      existing.stages[key] = value;
      changed.push(`${key}=${value ?? "–"}`);
    }
  }
  if (input.head !== undefined) existing.head = input.head;
  if (input.filter !== undefined) existing.filter = input.filter;
  if (changed.length > 0) {
    pushEvent(
      state,
      {
        type: "gate.updated",
        slice: input.slice,
        summary: `${input.slice}: ${changed.join(" ")}`,
      },
      now,
    );
  }
}

function stageSummary(stages: Record<string, number | null>): string {
  const parts = Object.entries(stages).map(
    ([key, value]) => `${key}=${value ?? "–"}`,
  );
  return parts.length > 0 ? parts.join(" ") : "(no stages yet)";
}

export function applyQueueReorder(
  state: LeadOpsState,
  queue: string[],
  now: string,
): void {
  const deduped = [...new Set(queue)];
  const changed =
    deduped.length !== state.queue.length ||
    deduped.some((item, index) => item !== state.queue[index]);
  state.queue = deduped;
  if (changed) {
    pushEvent(
      state,
      {
        type: "queue.reordered",
        summary: deduped.length > 0 ? deduped.join(", ") : "(queue empty)",
      },
      now,
    );
  }
}

export function applyDecisionUpsert(
  state: LeadOpsState,
  input: {
    id: string;
    question: string;
    options: string[];
    recommended?: string;
  },
  now: string,
): void {
  const existing = state.decisions.find((decision) => decision.id === input.id);
  if (!existing) {
    state.decisions.push({ ...input, status: "pending" });
    pushEvent(
      state,
      {
        type: "decision.created",
        summary: `${input.id}: ${input.question.slice(0, 120)}`,
      },
      now,
    );
    return;
  }
  existing.question = input.question;
  existing.options = input.options;
  if (input.recommended !== undefined) {
    existing.recommended = input.recommended;
  }
}

export function applyDecisionAnswer(
  state: LeadOpsState,
  decisionId: string,
  answer: string,
  now: string,
): void {
  const decision = state.decisions.find((item) => item.id === decisionId);
  if (!decision) {
    throw new LeadOpsError(
      `Decision ${decisionId} not found.`,
      404,
      "not_found",
    );
  }
  if (decision.status === "answered") {
    throw new LeadOpsError(
      `Decision ${decisionId} is already answered.`,
      409,
      "conflict",
    );
  }
  if (decision.options.length > 0 && !decision.options.includes(answer)) {
    throw new LeadOpsError(
      "Answer must be one of the decision options.",
      400,
      "invalid",
    );
  }
  decision.status = "answered";
  decision.answer = answer;
  decision.answeredAt = now;
  pushEvent(
    state,
    { type: "decision.answered", summary: `${decisionId}: ${answer}` },
    now,
  );
}

export function applyDeleteSlice(
  state: LeadOpsState,
  sliceId: string,
  now: string,
): void {
  const index = state.slices.findIndex((slice) => slice.id === sliceId);
  if (index === -1) {
    throw new LeadOpsError(`Slice ${sliceId} not found.`, 404, "not_found");
  }
  state.slices.splice(index, 1);
  state.gates = state.gates.filter((gate) => gate.slice !== sliceId);
  pushEvent(
    state,
    { type: "slice.deleted", slice: sliceId, summary: sliceId },
    now,
  );
}

export function applyAppendEvent(
  state: LeadOpsState,
  input: { type: string; summary: string; slice?: string; at?: string },
  now: string,
): void {
  pushEvent(state, input, now);
}
