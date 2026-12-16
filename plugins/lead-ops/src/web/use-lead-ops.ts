import { usePluginApi } from "@kaneo/plugin-sdk/web";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { decisionAnswerPath, projectStatePath } from "./paths.js";
import { projectStateKey } from "./query-keys.js";
import type { StateResponse } from "./types.js";

export function useProjectState(projectId: string) {
  const api = usePluginApi();
  return useQuery({
    queryKey: projectStateKey(projectId),
    queryFn: () => api.get<StateResponse>(projectStatePath(projectId)),
    select: (data) => data.state,
  });
}

export function useAnswerDecision(projectId: string) {
  const api = usePluginApi();
  const queryClient = useQueryClient();
  const key = projectStateKey(projectId);

  return useMutation({
    mutationFn: (input: { decisionId: string; answer: string }) =>
      api.post<StateResponse>(decisionAnswerPath(projectId, input.decisionId), {
        answer: input.answer,
      }),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
}
