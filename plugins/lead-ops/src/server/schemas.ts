import { z } from "zod";
import {
  gateSchema,
  laneSchema,
  leadOpsStateSchema,
  sliceSchema,
} from "./state.js";

export { laneSchema, sliceSchema, gateSchema, leadOpsStateSchema };

export const auditBodySchema = z.object({
  verdict: z.enum(["pass", "fail"]),
  tests: z.number().int().min(0).optional(),
  scope: z.array(z.string().trim().max(128)).max(50).optional(),
  evidence: z.array(z.string().trim().max(500)).max(50).optional(),
  at: z.string().trim().max(64).optional(),
});

export const queueBodySchema = z.object({
  queue: z.array(z.string().trim().min(1).max(128)).max(200),
});

export const decisionUpsertSchema = z.object({
  id: z.string().trim().min(1).max(128),
  question: z.string().trim().min(1).max(1000),
  options: z.array(z.string().trim().min(1).max(500)).min(1).max(10),
  recommended: z.string().trim().max(500).optional(),
});

export const decisionAnswerSchema = z.object({
  answer: z.string().trim().min(1).max(500),
});

export const manualEventSchema = z.object({
  type: z.string().trim().min(1).max(64),
  summary: z.string().trim().min(1).max(1000),
  slice: z.string().trim().max(128).optional(),
  at: z.string().trim().max(64).optional(),
});

export const setMasterHeadSchema = z.object({
  masterHead: z.string().trim().max(64),
});
