const root = ["plugin", "kaneo-plugin-lead-ops"] as const;

export function projectStateKey(projectId: string) {
  return [...root, "project", projectId] as const;
}
