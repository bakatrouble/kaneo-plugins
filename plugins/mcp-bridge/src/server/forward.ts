export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type BridgeErrorCode = "invalid_path" | "unavailable";

export class BridgeError extends Error {
  readonly status: number;
  readonly code: BridgeErrorCode;

  constructor(message: string, status: number, code: BridgeErrorCode) {
    super(message);
    this.name = "BridgeError";
    this.status = status;
    this.code = code;
  }
}

export const MAX_RESPONSE_CHARS = 200_000;

export type ForwardResult = {
  status: number;
  ok: boolean;
  text: string;
  truncated: boolean;
};

export type Forwarder = {
  request(method: string, path: string, body?: unknown): Promise<ForwardResult>;
};

export function assertSafePath(path: string): void {
  const hasControlOrSpace = [...path].some((char) => {
    const code = char.charCodeAt(0);
    return code <= 32 || code === 127;
  });
  if (
    path.length === 0 ||
    path.length > 2048 ||
    path.includes("..") ||
    path.includes("\\") ||
    path.includes("//") ||
    hasControlOrSpace
  ) {
    throw new BridgeError("Path is not allowed.", 400, "invalid_path");
  }
}

const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function assertPluginId(pluginId: string): void {
  if (!PLUGIN_ID_PATTERN.test(pluginId)) {
    throw new BridgeError("Invalid plugin id.", 400, "invalid_path");
  }
}

export function parseForwardedBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function createForwarder(options: {
  baseUrl: string;
  authorization?: string | null;
  xApiKey?: string | null;
  cookie?: string | null;
  fetchFn?: FetchFn;
}): Forwarder {
  const fetchFn = options.fetchFn ?? fetch;
  const baseUrl = options.baseUrl.replace(/\/+$/, "");

  return {
    async request(method, path, body) {
      assertSafePath(path);
      const headers: Record<string, string> = {
        Accept: "application/json",
      };
      if (options.authorization) {
        headers.Authorization = options.authorization;
      }
      if (options.xApiKey) {
        headers["x-api-key"] = options.xApiKey;
      }
      if (options.cookie) {
        headers.Cookie = options.cookie;
      }
      const bodyText =
        body !== undefined && method !== "GET" && method !== "HEAD"
          ? JSON.stringify(body)
          : undefined;
      if (bodyText !== undefined) {
        headers["Content-Type"] = "application/json";
      }

      let response: Response;
      try {
        response = await fetchFollowingRedirects(
          fetchFn,
          `${baseUrl}${path}`,
          method,
          headers,
          bodyText,
        );
      } catch {
        throw new BridgeError(
          "Could not reach the Kaneo API.",
          502,
          "unavailable",
        );
      }

      const raw = await response.text().catch(() => "");
      const truncated = raw.length > MAX_RESPONSE_CHARS;
      return {
        status: response.status,
        ok: response.ok,
        text: truncated ? raw.slice(0, MAX_RESPONSE_CHARS) : raw,
        truncated,
      };
    },
  };
}

const REDIRECT_STATUSES = new Set([301, 302, 307, 308]);

/**
 * Fetch with manual redirect handling. Behind a TLS-terminating proxy the
 * request origin is often plain http, and the proxy 308-redirects to https.
 * The fetch spec strips Authorization on cross-origin redirects (scheme
 * change counts), which would silently unauthenticate the forwarded call —
 * so same-host redirects are followed here with headers explicitly preserved.
 * Cross-host redirects are never followed with credentials attached.
 */
async function fetchFollowingRedirects(
  fetchFn: FetchFn,
  url: string,
  method: string,
  headers: Record<string, string>,
  bodyText?: string,
): Promise<Response> {
  let currentUrl = url;
  let currentMethod = method;
  let currentBody = bodyText;
  for (let hop = 0; hop <= 5; hop++) {
    const init: RequestInit = {
      method: currentMethod,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    };
    if (currentBody !== undefined) init.body = currentBody;
    const response = await fetchFn(currentUrl, init);
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    const location = response.headers.get("location");
    if (!location) return response;
    const next = new URL(location, currentUrl);
    if (next.host !== new URL(currentUrl).host) return response;
    if (response.status === 303) {
      currentMethod = "GET";
      currentBody = undefined;
    }
    currentUrl = next.toString();
  }
  throw new Error("Too many redirects");
}
