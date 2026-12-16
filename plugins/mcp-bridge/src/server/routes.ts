import { resolveApiBaseUrl } from "./config.js";
import type { Kaneo } from "./context.js";
import { createForwarder } from "./forward.js";
import { handleJsonRpc } from "./mcp.js";

export function registerRoutes(kaneo: Kaneo) {
  kaneo.routes.post("/mcp", async (c) => {
    const userId = c.get("userId");
    if (!userId) {
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32001, message: "Authentication required" },
        },
        401,
      );
    }

    const payload: unknown = await c.req.json().catch(() => null);
    if (payload === null) {
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        },
        400,
      );
    }

    const forwarder = createForwarder({
      baseUrl: resolveApiBaseUrl(kaneo, c.req.url),
      authorization: c.req.header("authorization") ?? null,
      xApiKey: c.req.header("x-api-key") ?? null,
      cookie: c.req.header("cookie") ?? null,
    });

    const response = await handleJsonRpc(payload, forwarder);
    if (response === null) {
      return c.body(null, 202);
    }
    return c.json(response);
  });

  kaneo.routes.get("/mcp", async (c) => {
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32601,
          message:
            "Method not found: this bridge is stateless POST-only (no SSE stream)",
        },
      },
      405,
    );
  });
}
