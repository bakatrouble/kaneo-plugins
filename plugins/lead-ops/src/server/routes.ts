import type { Context } from "hono";
import type { Kaneo } from "./context.js";
import {
  auditBodySchema,
  decisionAnswerSchema,
  decisionUpsertSchema,
  gateSchema,
  laneSchema,
  leadOpsStateSchema,
  manualEventSchema,
  queueBodySchema,
  setMasterHeadSchema,
  sliceSchema,
} from "./schemas.js";
import { LEAD_OPS_TOOL_DEFINITIONS, callLeadOpsTool } from "./mcp-tools.js";
import { getState, putState, updateState } from "./store.js";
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

function handleError(c: Context, error: unknown): Response {
  if (error instanceof LeadOpsError) {
    return c.json(
      { error: error.message, code: error.code },
      error.status as 400,
    );
  }
  return c.json({ error: "Something went wrong." }, 500);
}

function parseBody<T>(
  schema: {
    safeParse: (
      value: unknown,
    ) => { success: true; data: T } | { success: false };
  },
  value: unknown,
): T | null {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function registerRoutes(kaneo: Kaneo) {
  const readGuard = kaneo.guard.project("projectId", { project: ["read"] });
  const writeGuard = kaneo.guard.project("projectId", {
    project: ["update"],
  });

  kaneo.routes.get("/projects/:projectId/state", readGuard, async (c) => {
    const state = await getState(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("projectId"),
    );
    return c.json({ state });
  });

  kaneo.routes.put("/projects/:projectId/state", writeGuard, async (c) => {
    const body = parseBody(
      leadOpsStateSchema,
      await c.req.json().catch(() => null),
    );
    if (!body) {
      return c.json({ error: "Expected a full Lead Ops state document." }, 400);
    }
    const state = await putState(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("projectId"),
      body,
      new Date().toISOString(),
    );
    return c.json({ state });
  });

  kaneo.routes.post(
    "/projects/:projectId/master-head",
    writeGuard,
    async (c) => {
      const body = parseBody(
        setMasterHeadSchema,
        await c.req.json().catch(() => null),
      );
      if (!body) {
        return c.json({ error: "Expected { masterHead }." }, 400);
      }
      const state = await updateState(
        kaneo.storage(c.get("workspaceId")),
        c.req.param("projectId"),
        new Date().toISOString(),
        (draft) => {
          draft.masterHead = body.masterHead;
        },
      );
      return c.json({ state });
    },
  );

  kaneo.routes.post("/projects/:projectId/lanes", writeGuard, async (c) => {
    try {
      const body = parseBody(laneSchema, await c.req.json().catch(() => null));
      if (!body) return c.json({ error: "Expected a lane with id." }, 400);
      const state = await updateState(
        kaneo.storage(c.get("workspaceId")),
        c.req.param("projectId"),
        new Date().toISOString(),
        (draft) => applyLaneUpsert(draft, body, new Date().toISOString()),
      );
      return c.json({ state });
    } catch (error) {
      return handleError(c, error);
    }
  });

  kaneo.routes.post("/projects/:projectId/slices", writeGuard, async (c) => {
    try {
      const body = parseBody(sliceSchema, await c.req.json().catch(() => null));
      if (!body) return c.json({ error: "Expected a slice with id." }, 400);
      const state = await updateState(
        kaneo.storage(c.get("workspaceId")),
        c.req.param("projectId"),
        new Date().toISOString(),
        (draft) => applySliceUpsert(draft, body, new Date().toISOString()),
      );
      return c.json({ state });
    } catch (error) {
      return handleError(c, error);
    }
  });

  kaneo.routes.post(
    "/projects/:projectId/slices/:sliceId/audit",
    writeGuard,
    async (c) => {
      try {
        const body = parseBody(
          auditBodySchema,
          await c.req.json().catch(() => null),
        );
        if (!body) {
          return c.json(
            { error: "Expected an audit verdict (pass or fail)." },
            400,
          );
        }
        const state = await updateState(
          kaneo.storage(c.get("workspaceId")),
          c.req.param("projectId"),
          new Date().toISOString(),
          (draft) =>
            applySliceAudit(
              draft,
              c.req.param("sliceId"),
              body,
              new Date().toISOString(),
            ),
        );
        return c.json({ state });
      } catch (error) {
        return handleError(c, error);
      }
    },
  );

  kaneo.routes.delete(
    "/projects/:projectId/slices/:sliceId",
    writeGuard,
    async (c) => {
      try {
        const state = await updateState(
          kaneo.storage(c.get("workspaceId")),
          c.req.param("projectId"),
          new Date().toISOString(),
          (draft) =>
            applyDeleteSlice(
              draft,
              c.req.param("sliceId"),
              new Date().toISOString(),
            ),
        );
        return c.json({ state });
      } catch (error) {
        return handleError(c, error);
      }
    },
  );

  kaneo.routes.post("/projects/:projectId/gates", writeGuard, async (c) => {
    try {
      const body = parseBody(gateSchema, await c.req.json().catch(() => null));
      if (!body) {
        return c.json({ error: "Expected a gate with slice and stages." }, 400);
      }
      const state = await updateState(
        kaneo.storage(c.get("workspaceId")),
        c.req.param("projectId"),
        new Date().toISOString(),
        (draft) => applyGateUpdate(draft, body, new Date().toISOString()),
      );
      return c.json({ state });
    } catch (error) {
      return handleError(c, error);
    }
  });

  kaneo.routes.put("/projects/:projectId/queue", writeGuard, async (c) => {
    const body = parseBody(
      queueBodySchema,
      await c.req.json().catch(() => null),
    );
    if (!body) return c.json({ error: "Expected { queue: string[] }." }, 400);
    const state = await updateState(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("projectId"),
      new Date().toISOString(),
      (draft) => applyQueueReorder(draft, body.queue, new Date().toISOString()),
    );
    return c.json({ state });
  });

  kaneo.routes.post("/projects/:projectId/decisions", writeGuard, async (c) => {
    const body = parseBody(
      decisionUpsertSchema,
      await c.req.json().catch(() => null),
    );
    if (!body) {
      return c.json(
        { error: "Expected a decision with id, question and options." },
        400,
      );
    }
    const state = await updateState(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("projectId"),
      new Date().toISOString(),
      (draft) => applyDecisionUpsert(draft, body, new Date().toISOString()),
    );
    return c.json({ state });
  });

  kaneo.routes.post(
    "/projects/:projectId/decisions/:decisionId/answer",
    writeGuard,
    async (c) => {
      try {
        const body = parseBody(
          decisionAnswerSchema,
          await c.req.json().catch(() => null),
        );
        if (!body) return c.json({ error: "Expected { answer }." }, 400);
        const state = await updateState(
          kaneo.storage(c.get("workspaceId")),
          c.req.param("projectId"),
          new Date().toISOString(),
          (draft) =>
            applyDecisionAnswer(
              draft,
              c.req.param("decisionId"),
              body.answer,
              new Date().toISOString(),
            ),
        );
        return c.json({ state });
      } catch (error) {
        return handleError(c, error);
      }
    },
  );

  // Tool-discovery convention (see the @kaneo/mcp fork's plugin discovery): advertise MCP
  // tools at GET .../mcp/tools and dispatch at POST .../mcp/tools/call.
  kaneo.routes.get("/projects/:projectId/mcp/tools", readGuard, async (c) => {
    return c.json({ tools: LEAD_OPS_TOOL_DEFINITIONS });
  });

  kaneo.routes.post(
    "/projects/:projectId/mcp/tools/call",
    writeGuard,
    async (c) => {
      try {
        const body: unknown = await c.req.json().catch(() => null);
        const record =
          typeof body === "object" && body !== null
            ? (body as Record<string, unknown>)
            : null;
        const name = record?.name;
        if (typeof name !== "string" || !name) {
          return c.json({ error: "Expected { name, arguments }." }, 400);
        }
        const state = await callLeadOpsTool(
          name,
          record?.arguments ?? {},
          kaneo.storage(c.get("workspaceId")),
          c.req.param("projectId"),
        );
        return c.json({ state });
      } catch (error) {
        return handleError(c, error);
      }
    },
  );

  kaneo.routes.post("/projects/:projectId/events", writeGuard, async (c) => {
    const body = parseBody(
      manualEventSchema,
      await c.req.json().catch(() => null),
    );
    if (!body) {
      return c.json({ error: "Expected an event with type and summary." }, 400);
    }
    const state = await updateState(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("projectId"),
      new Date().toISOString(),
      (draft) => applyAppendEvent(draft, body, new Date().toISOString()),
    );
    return c.json({ state });
  });
}
