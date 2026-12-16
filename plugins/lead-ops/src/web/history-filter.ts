import type { LeadEvent } from "./types.js";

export type HistoryCategory =
  | "all"
  | "slices"
  | "gates"
  | "decisions"
  | "lanes"
  | "queue"
  | "other";

export type HistoryFilter = {
  category: HistoryCategory;
  query: string;
  slice: string | null;
};

export function eventCategory(
  event: LeadEvent,
): Exclude<HistoryCategory, "all"> {
  const prefix = event.type.split(".")[0];
  switch (prefix) {
    case "slice":
      return "slices";
    case "gate":
      return "gates";
    case "decision":
      return "decisions";
    case "lane":
      return "lanes";
    case "queue":
      return "queue";
    default:
      return "other";
  }
}

export function filterEvents(
  events: LeadEvent[],
  filter: HistoryFilter,
): LeadEvent[] {
  const query = filter.query.trim().toLowerCase();
  return events.filter((event) => {
    if (filter.category !== "all" && eventCategory(event) !== filter.category) {
      return false;
    }
    if (
      filter.slice !== null &&
      event.slice !== filter.slice &&
      !event.summary.includes(filter.slice)
    ) {
      return false;
    }
    if (query.length === 0) return true;
    const haystack =
      `${event.type} ${event.slice ?? ""} ${event.summary}`.toLowerCase();
    return haystack.includes(query);
  });
}

export function countByCategory(events: LeadEvent[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const event of events) {
    const category = eventCategory(event);
    counts[category] = (counts[category] ?? 0) + 1;
  }
  return counts;
}
