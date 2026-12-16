import type { Kaneo } from "./context.js";

export function resolveApiBaseUrl(kaneo: Kaneo, requestUrl: string): string {
  const configured = kaneo.options.apiBaseUrl?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  try {
    return new URL(requestUrl).origin;
  } catch {
    return "http://localhost:1337";
  }
}
