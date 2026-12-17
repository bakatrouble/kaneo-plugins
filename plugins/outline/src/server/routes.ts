import type { Context } from "hono";
import { outlineClientFor } from "./config.js";
import type { Kaneo } from "./context.js";
import { addLink, getLinks, removeLink } from "./links.js";
import {
  OUTLINE_TOOL_DEFINITIONS,
  OutlineToolError,
  PREVIEW_MAX_CHARS,
  callOutlineTool,
} from "./mcp-tools.js";
import { OutlineError } from "./outline-client.js";
import {
  createDocumentBodySchema,
  linkedDocSchema,
  searchBodySchema,
} from "./schemas.js";

function handleOutlineError(c: Context, error: unknown): Response {
  if (error instanceof OutlineToolError) {
    return c.json({ error: error.message }, error.status as 400);
  }
  if (error instanceof OutlineError) {
    return c.json(
      { error: error.message, code: error.code },
      error.status as 400,
    );
  }
  if (error instanceof Error && error.name === "ZodError") {
    return c.json({ error: "Invalid request body." }, 400);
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
  kaneo.routes.get(
    "/projects/:projectId/tasks/:taskId/links",
    kaneo.guard.task(
      "taskId",
      { task: ["read"] },
      { projectParam: "projectId" },
    ),
    async (c) => {
      const links = await getLinks(
        kaneo.storage(c.get("workspaceId")),
        c.req.param("projectId"),
        c.req.param("taskId"),
      );
      return c.json({ links });
    },
  );

  kaneo.routes.post(
    "/projects/:projectId/tasks/:taskId/links",
    kaneo.guard.task(
      "taskId",
      { task: ["update"] },
      { projectParam: "projectId" },
    ),
    async (c) => {
      const body = parseBody(
        linkedDocSchema,
        await c.req.json().catch(() => null),
      );
      if (!body) {
        return c.json(
          { error: "Expected a linked document with id, title and url." },
          400,
        );
      }
      const links = await addLink(
        kaneo.storage(c.get("workspaceId")),
        c.req.param("projectId"),
        c.req.param("taskId"),
        body,
      );
      return c.json({ links });
    },
  );

  kaneo.routes.delete(
    "/projects/:projectId/tasks/:taskId/links/:docId",
    kaneo.guard.task(
      "taskId",
      { task: ["update"] },
      { projectParam: "projectId" },
    ),
    async (c) => {
      const links = await removeLink(
        kaneo.storage(c.get("workspaceId")),
        c.req.param("projectId"),
        c.req.param("taskId"),
        c.req.param("docId"),
      );
      return c.json({ links });
    },
  );

  kaneo.routes.get(
    "/projects/:projectId/tasks/:taskId/links/:docId/preview",
    kaneo.guard.task(
      "taskId",
      { task: ["read"] },
      { projectParam: "projectId" },
    ),
    async (c) => {
      try {
        const storage = kaneo.storage(c.get("workspaceId"));
        const links = await getLinks(
          storage,
          c.req.param("projectId"),
          c.req.param("taskId"),
        );
        const linked = links.find((link) => link.id === c.req.param("docId"));
        if (!linked) {
          return c.json({ error: "Linked document not found." }, 404);
        }
        const { client } = await outlineClientFor(kaneo, c.get("workspaceId"));
        const info = await client.info(linked.id);
        const truncated = info.text.length > PREVIEW_MAX_CHARS;
        return c.json({
          ...info,
          text: truncated ? info.text.slice(0, PREVIEW_MAX_CHARS) : info.text,
          truncated,
        });
      } catch (error) {
        return handleOutlineError(c, error);
      }
    },
  );

  kaneo.routes.post(
    "/projects/:projectId/tasks/:taskId/documents",
    kaneo.guard.task(
      "taskId",
      { task: ["update"] },
      { projectParam: "projectId" },
    ),
    async (c) => {
      try {
        const body = parseBody(
          createDocumentBodySchema,
          await c.req.json().catch(() => null),
        );
        if (!body) {
          return c.json({ error: "Expected a document title." }, 400);
        }
        const { client, defaultCollectionId } = await outlineClientFor(
          kaneo,
          c.get("workspaceId"),
        );
        const doc = await client.create(body, defaultCollectionId);
        const links = await addLink(
          kaneo.storage(c.get("workspaceId")),
          c.req.param("projectId"),
          c.req.param("taskId"),
          doc,
        );
        return c.json({ doc, links }, 201);
      } catch (error) {
        return handleOutlineError(c, error);
      }
    },
  );

  // Tool-discovery convention (see the @kaneo/mcp fork's plugin discovery): advertise MCP
  // tools at GET .../mcp/tools and dispatch at POST .../mcp/tools/call.
  // Task-scoped, so bridge callers pass path=/projects/<id>/tasks/<id>.
  kaneo.routes.get(
    "/projects/:projectId/tasks/:taskId/mcp/tools",
    kaneo.guard.task(
      "taskId",
      { task: ["read"] },
      { projectParam: "projectId" },
    ),
    async (c) => {
      return c.json({ tools: OUTLINE_TOOL_DEFINITIONS });
    },
  );

  kaneo.routes.post(
    "/projects/:projectId/tasks/:taskId/mcp/tools/call",
    kaneo.guard.task(
      "taskId",
      { task: ["update"] },
      { projectParam: "projectId" },
    ),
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
        const workspaceId = c.get("workspaceId");
        const result = await callOutlineTool(name, record?.arguments ?? {}, {
          storage: kaneo.storage(workspaceId),
          getClient: () => outlineClientFor(kaneo, workspaceId),
          projectId: c.req.param("projectId"),
          taskId: c.req.param("taskId"),
        });
        return c.json({ result });
      } catch (error) {
        return handleOutlineError(c, error);
      }
    },
  );

  kaneo.routes.post(
    "/workspaces/:workspaceId/search",
    kaneo.guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      try {
        const body = parseBody(
          searchBodySchema,
          await c.req.json().catch(() => null),
        );
        if (!body) {
          return c.json({ error: "Expected a search query." }, 400);
        }
        const { client } = await outlineClientFor(kaneo, c.get("workspaceId"));
        const results = await client.search(body.query);
        return c.json({ results });
      } catch (error) {
        return handleOutlineError(c, error);
      }
    },
  );

  kaneo.routes.get(
    "/workspaces/:workspaceId/collections",
    kaneo.guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      try {
        const { client } = await outlineClientFor(kaneo, c.get("workspaceId"));
        const collections = await client.listCollections();
        return c.json({ collections });
      } catch (error) {
        return handleOutlineError(c, error);
      }
    },
  );
}
