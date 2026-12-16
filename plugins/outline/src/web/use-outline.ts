import { usePluginApi } from "@kaneo/plugin-sdk/web";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CollectionsResponse,
  CreateResponse,
  LinkedDoc,
  LinksResponse,
  PreviewResponse,
  SearchResponse,
} from "./types.js";
import {
  collectionsPath,
  searchPath,
  taskDocumentsPath,
  taskLinkPath,
  taskLinksPath,
  taskPreviewPath,
} from "./paths.js";
import { collectionsKey, linksKey, previewKey } from "./query-keys.js";

export function useLinks(projectId: string, taskId: string) {
  const api = usePluginApi();
  return useQuery({
    queryKey: linksKey(projectId, taskId),
    queryFn: () => api.get<LinksResponse>(taskLinksPath(projectId, taskId)),
    select: (data) => data.links,
  });
}

export function useAttachLink(projectId: string, taskId: string) {
  const api = usePluginApi();
  const queryClient = useQueryClient();
  const key = linksKey(projectId, taskId);

  return useMutation({
    mutationFn: (doc: LinkedDoc) =>
      api.post<LinksResponse>(taskLinksPath(projectId, taskId), doc),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
}

export function useRemoveLink(projectId: string, taskId: string) {
  const api = usePluginApi();
  const queryClient = useQueryClient();
  const key = linksKey(projectId, taskId);

  return useMutation({
    mutationFn: (docId: string) =>
      api.delete<LinksResponse>(taskLinkPath(projectId, taskId, docId)),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
}

export function useSearchDocuments(workspaceId: string) {
  const api = usePluginApi();

  return useMutation({
    mutationFn: (query: string) =>
      api.post<SearchResponse>(searchPath(workspaceId), { query }),
  });
}

export function useCollections(workspaceId: string, enabled: boolean) {
  const api = usePluginApi();
  return useQuery({
    queryKey: collectionsKey(workspaceId),
    queryFn: () => api.get<CollectionsResponse>(collectionsPath(workspaceId)),
    select: (data) => data.collections,
    enabled,
  });
}

export function useCreateDocument(projectId: string, taskId: string) {
  const api = usePluginApi();
  const queryClient = useQueryClient();
  const key = linksKey(projectId, taskId);

  return useMutation({
    mutationFn: (body: {
      title: string;
      text?: string;
      collectionId?: string;
      publish?: boolean;
    }) => api.post<CreateResponse>(taskDocumentsPath(projectId, taskId), body),
    onSuccess: (data) => queryClient.setQueryData(key, { links: data.links }),
  });
}

export function useDocumentPreview(
  projectId: string,
  taskId: string,
  docId: string | null,
) {
  const api = usePluginApi();
  return useQuery({
    queryKey: previewKey(projectId, taskId, docId),
    queryFn: () =>
      api.get<PreviewResponse>(
        taskPreviewPath(projectId, taskId, docId as string),
      ),
    enabled: docId !== null,
  });
}
