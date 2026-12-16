import { Badge, Button, Skeleton } from "@kaneo/plugin-sdk/ui";
import { useT, useToast, type ProjectViewProps } from "@kaneo/plugin-sdk/web";
import type { Decision, Slice } from "./types.js";
import { useAnswerDecision, useProjectState } from "./use-lead-ops.js";

const SLICE_STATUS_ORDER = [
  "gating",
  "running",
  "lane-complete",
  "audited-pass",
  "rebased",
  "queued",
  "merged",
  "audited-fail",
  "failed",
  "dropped",
] as const;

function shortHash(value: string | undefined): string {
  return value ? value.slice(0, 8) : "—";
}

function formatTime(value: string | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function groupSlices(slices: Slice[]): [string, Slice[]][] {
  const groups = new Map<string, Slice[]>();
  for (const slice of slices) {
    const status = slice.status ?? "queued";
    const list = groups.get(status) ?? [];
    list.push(slice);
    groups.set(status, list);
  }
  const ordered: [string, Slice[]][] = [];
  for (const status of SLICE_STATUS_ORDER) {
    const list = groups.get(status);
    if (list) {
      ordered.push([status, list]);
      groups.delete(status);
    }
  }
  for (const [status, list] of groups) {
    ordered.push([status, list]);
  }
  return ordered;
}

export function LeadOpsView({ projectId }: ProjectViewProps) {
  const t = useT();
  const toast = useToast();
  const stateQuery = useProjectState(projectId);
  const answer = useAnswerDecision(projectId);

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

  const state = stateQuery.data;
  const pending = state.decisions.filter(
    (decision) => decision.status !== "answered",
  );
  const answered = state.decisions.filter(
    (decision) => decision.status === "answered",
  );
  const sliceGroups = groupSlices(state.slices);
  const recentEvents = [...state.events].slice(-30).reverse();
  const isEmpty =
    state.lanes.length === 0 &&
    state.slices.length === 0 &&
    state.gates.length === 0 &&
    state.decisions.length === 0 &&
    state.queue.length === 0;

  const handleAnswer = (decision: Decision, option: string) => {
    answer.mutate(
      { decisionId: decision.id, answer: option },
      { onError: () => toast.error(t("view.saveError")) },
    );
  };

  return (
    <div className="lop-view">
      <header className="lop-header">
        <span className="lop-title">{t("view.title")}</span>
        <span className="lop-muted">{state.project}</span>
        {state.masterHead ? (
          <Badge variant="outline">
            {t("view.masterHead")} {shortHash(state.masterHead)}
          </Badge>
        ) : null}
        {state.updatedAt ? (
          <span className="lop-muted">{formatTime(state.updatedAt)}</span>
        ) : null}
      </header>

      {isEmpty ? <p className="lop-muted">{t("view.empty")}</p> : null}

      {state.queue.length > 0 ? (
        <section className="lop-section">
          <h3 className="lop-section-title">{t("view.queue")}</h3>
          <ol className="lop-queue">
            {state.queue.map((item) => (
              <li key={item} className="lop-chip">
                {item}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {pending.length > 0 ? (
        <section className="lop-section">
          <h3 className="lop-section-title">{t("view.pendingDecisions")}</h3>
          {pending.map((decision) => (
            <article key={decision.id} className="lop-decision">
              <p className="lop-decision-question">{decision.question}</p>
              <div className="lop-decision-options">
                {decision.options.map((option) => (
                  <Button
                    key={option}
                    type="button"
                    size="sm"
                    variant={
                      option === decision.recommended ? "default" : "outline"
                    }
                    disabled={answer.isPending}
                    onClick={() => handleAnswer(decision, option)}
                  >
                    {t("view.answer")}: {option}
                    {option === decision.recommended
                      ? ` (${t("view.recommended")})`
                      : ""}
                  </Button>
                ))}
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {state.lanes.length > 0 ? (
        <section className="lop-section">
          <h3 className="lop-section-title">{t("view.lanes")}</h3>
          <ul className="lop-list">
            {state.lanes.map((lane) => (
              <li key={lane.id} className="lop-row">
                <span className="lop-row-main">
                  <span className="lop-mono">{lane.id}</span>
                  {lane.task ? (
                    <span className="lop-muted">{lane.task}</span>
                  ) : null}
                  {lane.currentSlice ? (
                    <span className="lop-muted">{lane.currentSlice}</span>
                  ) : null}
                </span>
                {lane.worktree ? (
                  <span className="lop-mono lop-truncate">{lane.worktree}</span>
                ) : null}
                {lane.branch ? (
                  <span className="lop-mono">{lane.branch}</span>
                ) : null}
                {lane.status ? <Badge>{lane.status}</Badge> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {sliceGroups.length > 0 ? (
        <section className="lop-section">
          <h3 className="lop-section-title">
            {t("view.slices")} ·{" "}
            {t("view.sliceCount", { count: state.slices.length })}
          </h3>
          {sliceGroups.map(([status, slices]) => (
            <div key={status} className="lop-group">
              <h4 className="lop-group-title">
                {status} ({slices.length})
              </h4>
              <ul className="lop-list">
                {slices.map((slice) => (
                  <li key={slice.id} className="lop-row">
                    <span className="lop-row-main">
                      <span className="lop-mono">{slice.id}</span>
                      <span>{slice.title ?? slice.id}</span>
                    </span>
                    {slice.lane ? (
                      <span className="lop-muted">{slice.lane}</span>
                    ) : null}
                    <span className="lop-mono">
                      {shortHash(slice.base)} → {shortHash(slice.head)}
                    </span>
                    {slice.audit ? (
                      <Badge
                        variant={
                          slice.audit.verdict === "fail"
                            ? "destructive"
                            : "success"
                        }
                      >
                        {slice.audit.verdict ?? "audit"}
                        {slice.audit.tests !== undefined
                          ? ` · ${t("view.tests", { count: slice.audit.tests })}`
                          : ""}
                      </Badge>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}

      {state.gates.length > 0 ? (
        <section className="lop-section">
          <h3 className="lop-section-title">{t("view.gates")}</h3>
          <ul className="lop-list">
            {state.gates.map((gate) => (
              <li key={gate.slice} className="lop-row">
                <span className="lop-row-main">
                  <span className="lop-mono">{gate.slice}</span>
                  {gate.head ? (
                    <span className="lop-mono">{shortHash(gate.head)}</span>
                  ) : null}
                  {gate.filter ? (
                    <Badge variant="outline">{gate.filter}</Badge>
                  ) : null}
                </span>
                <span className="lop-stages">
                  {Object.entries(gate.stages).map(([stage, value]) => (
                    <Badge
                      key={stage}
                      variant={
                        value === null
                          ? "secondary"
                          : value === 0
                            ? "success"
                            : "destructive"
                      }
                    >
                      {stage}: {value ?? "–"}
                    </Badge>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {answered.length > 0 ? (
        <section className="lop-section">
          <h3 className="lop-section-title">{t("view.answeredDecisions")}</h3>
          <ul className="lop-list">
            {answered.map((decision) => (
              <li key={decision.id} className="lop-row">
                <span className="lop-row-main">
                  <span className="lop-mono">{decision.id}</span>
                  <span>{decision.question}</span>
                </span>
                {decision.answer ? (
                  <Badge variant="success">{decision.answer}</Badge>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="lop-section">
        <h3 className="lop-section-title">{t("view.events")}</h3>
        {recentEvents.length === 0 ? (
          <p className="lop-muted">{t("view.noEvents")}</p>
        ) : (
          <ul className="lop-events">
            {recentEvents.map((event, index) => (
              <li key={`${event.at}-${index}`} className="lop-event">
                <span className="lop-mono lop-muted">
                  {formatTime(event.at)}
                </span>
                <span className="lop-mono">{event.type}</span>
                <span>{event.summary}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
