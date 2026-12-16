import { z } from "zod";

export type Lane = {
  id: string;
  task?: string;
  sessionId?: string;
  worktree?: string;
  branch?: string;
  status?: string;
  currentSlice?: string;
};

export type SliceAudit = {
  verdict?: "pass" | "fail";
  tests?: number;
  scope: string[];
  evidence: string[];
  at?: string;
};

export type Slice = {
  id: string;
  lane?: string;
  seq?: number;
  title?: string;
  head?: string;
  base?: string;
  status?: string;
  audit?: SliceAudit;
  links?: { docs?: string };
};

export type Gate = {
  slice: string;
  head?: string;
  filter?: string;
  stages: Record<string, number | null>;
};

export type Decision = {
  id: string;
  question: string;
  options: string[];
  recommended?: string;
  status: string;
  answer?: string;
  answeredAt?: string;
};

export type LeadEvent = {
  at: string;
  type: string;
  slice?: string;
  summary: string;
};

export type LeadOpsState = {
  version: 1;
  project: string;
  masterHead?: string;
  updatedAt?: string;
  queue: string[];
  lanes: Lane[];
  slices: Slice[];
  gates: Gate[];
  decisions: Decision[];
  events: LeadEvent[];
};

export const MAX_EVENTS = 200;

export function defaultState(projectId: string): LeadOpsState {
  return {
    version: 1,
    project: projectId,
    queue: [],
    lanes: [],
    slices: [],
    gates: [],
    decisions: [],
    events: [],
  };
}

const shortString = (max: number) => z.string().trim().max(max);
const optionalShort = (max: number) => shortString(max).optional();

export const laneSchema = z.object({
  id: shortString(128).min(1),
  task: optionalShort(128),
  sessionId: optionalShort(128),
  worktree: optionalShort(512),
  branch: optionalShort(256),
  status: optionalShort(64),
  currentSlice: optionalShort(128),
});

export const auditSchema = z.object({
  verdict: z.enum(["pass", "fail"]).optional(),
  tests: z.number().int().min(0).optional(),
  scope: z.array(shortString(128)).max(50).default([]),
  evidence: z.array(shortString(500)).max(50).default([]),
  at: optionalShort(64),
});

export const sliceSchema = z.object({
  id: shortString(128).min(1),
  lane: optionalShort(128),
  seq: z.number().int().min(0).optional(),
  title: optionalShort(200),
  head: optionalShort(64),
  base: optionalShort(64),
  status: optionalShort(64),
  audit: auditSchema.optional(),
  links: z.object({ docs: optionalShort(512) }).optional(),
});

export const gateSchema = z.object({
  slice: shortString(128).min(1),
  head: optionalShort(64),
  filter: optionalShort(32),
  stages: z.record(z.string(), z.number().int().nullable()),
});

export const decisionSchema = z.object({
  id: shortString(128).min(1),
  question: shortString(1000).min(1),
  options: z.array(shortString(500).min(1)).min(1).max(10),
  recommended: optionalShort(500),
  status: z.string().trim().max(64).default("pending"),
  answer: optionalShort(500),
  answeredAt: optionalShort(64),
});

export const eventSchema = z.object({
  at: shortString(64).min(1),
  type: shortString(64).min(1),
  slice: optionalShort(128),
  summary: shortString(1000).min(1),
});

export const leadOpsStateSchema = z.object({
  version: z.literal(1),
  project: shortString(256).min(1),
  masterHead: optionalShort(64),
  updatedAt: optionalShort(64),
  queue: z.array(shortString(128)).max(200),
  lanes: z.array(laneSchema).max(200),
  slices: z.array(sliceSchema).max(1000),
  gates: z.array(gateSchema).max(1000),
  decisions: z.array(decisionSchema).max(200),
  events: z.array(eventSchema).max(MAX_EVENTS),
});

export function parseStoredState(
  projectId: string,
  raw: unknown,
): LeadOpsState {
  const parsed = leadOpsStateSchema.safeParse(raw);
  return parsed.success ? parsed.data : defaultState(projectId);
}
