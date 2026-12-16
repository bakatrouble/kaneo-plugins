function enc(value: string): string {
  return encodeURIComponent(value);
}

export function projectStatePath(projectId: string): string {
  return `/projects/${enc(projectId)}/state`;
}

export function decisionAnswerPath(
  projectId: string,
  decisionId: string,
): string {
  return `/projects/${enc(projectId)}/decisions/${enc(decisionId)}/answer`;
}
