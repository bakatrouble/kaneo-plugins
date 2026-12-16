import { z } from "zod";

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type LinkedDoc = {
  id: string;
  title: string;
  url: string;
};

export type SearchResult = LinkedDoc & { snippet: string };

export type OutlineCollection = {
  id: string;
  name: string;
};

export type OutlineDocumentInfo = LinkedDoc & {
  text: string;
  updatedAt?: string;
};

export type CreateDocumentInput = {
  title: string;
  text?: string;
  collectionId?: string;
  publish?: boolean;
};

export type OutlineErrorCode =
  | "not_configured"
  | "outline_error"
  | "outline_unavailable"
  | "invalid_response";

export class OutlineError extends Error {
  readonly status: number;
  readonly code: OutlineErrorCode;

  constructor(message: string, status: number, code: OutlineErrorCode) {
    super(message);
    this.name = "OutlineError";
    this.status = status;
    this.code = code;
  }
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new OutlineError(
      "Outline URL is not a valid URL. Check the workspace plugin settings.",
      503,
      "not_configured",
    );
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new OutlineError(
      "Outline URL must start with https:// or http://. Check the workspace plugin settings.",
      503,
      "not_configured",
    );
  }
  return trimmed;
}

export function toLinkedDoc(
  document: { id: string; title: string; url?: string; urlId?: string },
  baseUrl: string,
): LinkedDoc {
  let url: string;
  if (document.url?.startsWith("/")) {
    url = `${baseUrl}${document.url}`;
  } else if (document.url && /^https?:\/\//.test(document.url)) {
    url = document.url;
  } else if (document.urlId) {
    url = `${baseUrl}/doc/${document.urlId}`;
  } else {
    url = `${baseUrl}/doc/${document.id}`;
  }
  return { id: document.id, title: document.title, url };
}

const documentSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().optional(),
  urlId: z.string().optional(),
  text: z.string().optional(),
  updatedAt: z.string().optional(),
});

const searchResponseSchema = z.object({
  data: z.array(
    z.object({
      context: z.string().optional(),
      document: documentSchema,
    }),
  ),
});

const documentResponseSchema = z.object({ data: documentSchema });

const collectionsResponseSchema = z.object({
  data: z.array(z.object({ id: z.string(), name: z.string() })),
});

const errorResponseSchema = z.object({
  message: z.string().optional(),
  error: z.string().optional(),
});

export function resolveCreatePayload(
  input: CreateDocumentInput,
  defaultCollectionId?: string,
): {
  title: string;
  text: string;
  collectionId?: string;
  publish: boolean;
} {
  const collectionId =
    input.collectionId?.trim() || defaultCollectionId?.trim() || undefined;
  const publish = input.publish ?? Boolean(collectionId);
  if (publish && !collectionId) {
    throw new OutlineError(
      "Cannot publish a document without a collection. Pick a collection or set the default collection ID in the workspace plugin settings.",
      400,
      "outline_error",
    );
  }
  return {
    title: input.title,
    text: input.text ?? "",
    ...(collectionId ? { collectionId } : {}),
    publish,
  };
}

export function createOutlineClient(
  config: { baseUrl: string; apiToken: string },
  fetchFn: FetchFn = fetch,
) {
  const baseUrl = normalizeBaseUrl(config.baseUrl);

  async function post(method: string, body: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}/api/${method}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new OutlineError(
        "Could not reach Outline. Check the Outline URL in the workspace plugin settings.",
        502,
        "outline_unavailable",
      );
    }

    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const parsed = errorResponseSchema.safeParse(payload);
      const detail =
        parsed.success && (parsed.data.message ?? parsed.data.error)
          ? (parsed.data.message ?? parsed.data.error)
          : undefined;
      const status = [400, 401, 403, 404, 429].includes(response.status)
        ? response.status
        : 502;
      throw new OutlineError(
        detail
          ? `Outline returned an error: ${detail.slice(0, 200)}`
          : "Outline returned an error.",
        status,
        "outline_error",
      );
    }

    return payload;
  }

  function parse<T>(schema: z.ZodType<T>, payload: unknown): T {
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new OutlineError(
        "Outline returned an unexpected response.",
        502,
        "invalid_response",
      );
    }
    return parsed.data;
  }

  return {
    async search(query: string, limit = 8): Promise<SearchResult[]> {
      const payload = parse(
        searchResponseSchema,
        await post("documents.search", { query, limit }),
      );
      return payload.data.map((item) => ({
        ...toLinkedDoc(item.document, baseUrl),
        snippet: item.context ?? "",
      }));
    },

    async info(id: string): Promise<OutlineDocumentInfo> {
      const payload = parse(
        documentResponseSchema,
        await post("documents.info", { id }),
      );
      return {
        ...toLinkedDoc(payload.data, baseUrl),
        text: payload.data.text ?? "",
        ...(payload.data.updatedAt
          ? { updatedAt: payload.data.updatedAt }
          : {}),
      };
    },

    async create(
      input: CreateDocumentInput,
      defaultCollectionId?: string,
    ): Promise<LinkedDoc> {
      const body = resolveCreatePayload(input, defaultCollectionId);
      const payload = parse(
        documentResponseSchema,
        await post("documents.create", body),
      );
      return toLinkedDoc(payload.data, baseUrl);
    },

    async listCollections(limit = 100): Promise<OutlineCollection[]> {
      const payload = parse(
        collectionsResponseSchema,
        await post("collections.list", { limit }),
      );
      return payload.data;
    },
  };
}

export type OutlineClient = ReturnType<typeof createOutlineClient>;
