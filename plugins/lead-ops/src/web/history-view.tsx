import { Badge, Button, Input, Skeleton } from "@kaneo/plugin-sdk/ui";
import { useT, type ProjectViewProps } from "@kaneo/plugin-sdk/web";
import { useState } from "react";
import {
  countByCategory,
  filterEvents,
  type HistoryCategory,
} from "./history-filter.js";
import { useProjectState } from "./use-lead-ops.js";

const CATEGORIES: { id: HistoryCategory; labelKey: string }[] = [
  { id: "all", labelKey: "history.all" },
  { id: "slices", labelKey: "history.slices" },
  { id: "gates", labelKey: "history.gates" },
  { id: "decisions", labelKey: "history.decisions" },
  { id: "lanes", labelKey: "history.lanes" },
  { id: "queue", labelKey: "history.queue" },
  { id: "other", labelKey: "history.other" },
];

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function HistoryView({ projectId }: ProjectViewProps) {
  const t = useT();
  const stateQuery = useProjectState(projectId);
  const [category, setCategory] = useState<HistoryCategory>("all");
  const [query, setQuery] = useState("");
  const [sliceFilter, setSliceFilter] = useState<string | null>(null);
  const [newestFirst, setNewestFirst] = useState(true);

  if (stateQuery.isPending) {
    return <Skeleton className="lop-skeleton" />;
  }
  if (stateQuery.isError || !stateQuery.data) {
    return (
      <div className="lop-view">
        <p className="lop-error">{t("view.loadError")}</p>
      </div>
    );
  }

  const events = stateQuery.data.events;
  const filtered = filterEvents(events, {
    category,
    query,
    slice: sliceFilter,
  });
  const ordered = newestFirst ? [...filtered].reverse() : filtered;
  const counts = countByCategory(events);

  return (
    <div className="lop-view">
      <header className="lop-header">
        <span className="lop-title">{t("history.title")}</span>
        <span className="lop-muted">
          {t("history.showing", {
            shown: ordered.length,
            total: events.length,
          })}
        </span>
      </header>

      {events.length === 0 ? (
        <p className="lop-muted">{t("view.noEvents")}</p>
      ) : (
        <>
          <div className="lop-history-controls">
            <div
              className="lop-history-categories"
              role="group"
              aria-label={t("history.categories")}
            >
              {CATEGORIES.map((item) => {
                const count =
                  item.id === "all" ? events.length : (counts[item.id] ?? 0);
                return (
                  <Button
                    key={item.id}
                    type="button"
                    size="xs"
                    variant={category === item.id ? "default" : "outline"}
                    aria-pressed={category === item.id}
                    onClick={() => setCategory(item.id)}
                  >
                    {t(item.labelKey)} ({count})
                  </Button>
                );
              })}
            </div>

            <label className="lop-history-search">
              <span className="lop-sr-only">{t("history.searchLabel")}</span>
              <Input
                type="text"
                value={query}
                placeholder={t("history.searchPlaceholder")}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>

            <Button
              type="button"
              size="xs"
              variant="outline"
              aria-pressed={newestFirst}
              onClick={() => setNewestFirst((value) => !value)}
            >
              {newestFirst
                ? t("history.newestFirst")
                : t("history.oldestFirst")}
            </Button>
          </div>

          {sliceFilter ? (
            <div className="lop-history-slice-filter">
              <Badge variant="info">{sliceFilter}</Badge>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                aria-label={t("history.clearSliceFilter")}
                onClick={() => setSliceFilter(null)}
              >
                ×
              </Button>
            </div>
          ) : null}

          {ordered.length === 0 ? (
            <p className="lop-muted">{t("history.noMatches")}</p>
          ) : (
            <ul className="lop-events">
              {ordered.map((event, index) => (
                <li
                  key={`${event.at}-${event.type}-${index}`}
                  className="lop-event"
                >
                  <span className="lop-mono lop-muted">
                    {formatTime(event.at)}
                  </span>
                  <span className="lop-mono">{event.type}</span>
                  {event.slice ? (
                    <button
                      type="button"
                      className="lop-history-slice"
                      title={event.slice}
                      onClick={() => setSliceFilter(event.slice ?? null)}
                    >
                      {event.slice}
                    </button>
                  ) : null}
                  <span>{event.summary}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
