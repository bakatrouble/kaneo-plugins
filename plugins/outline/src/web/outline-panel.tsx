import { Badge, Button, Input, Skeleton, Spinner } from "@kaneo/plugin-sdk/ui";
import {
  isPluginApiError,
  usePlugin,
  useT,
  useTask,
  useToast,
  type TaskPanelProps,
} from "@kaneo/plugin-sdk/web";
import { useEffect, useState } from "react";
import { MarkdownPreview } from "./preview.js";
import type { LinkedDoc, OutlinePublicSettings } from "./types.js";
import {
  useAttachLink,
  useCollections,
  useCreateDocument,
  useDocumentPreview,
  useLinks,
  useRemoveLink,
  useSearchDocuments,
} from "./use-outline.js";

function isNotConfigured(error: Error | null): boolean {
  return isPluginApiError(error) && error.status === 503;
}

export function OutlinePanel({
  workspaceId,
  projectId,
  taskId,
}: TaskPanelProps) {
  const t = useT();
  const toast = useToast();
  const { settings } = usePlugin<OutlinePublicSettings>();
  const task = useTask(taskId);

  const linksQuery = useLinks(projectId, taskId);
  const attach = useAttachLink(projectId, taskId);
  const remove = useRemoveLink(projectId, taskId);
  const search = useSearchDocuments(workspaceId);
  const create = useCreateDocument(projectId, taskId);

  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [docTitle, setDocTitle] = useState("");
  const [docText, setDocText] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [publish, setPublish] = useState(true);
  const [titleEdited, setTitleEdited] = useState(false);
  const [textEdited, setTextEdited] = useState(false);

  const collections = useCollections(workspaceId, showCreate);
  const preview = useDocumentPreview(projectId, taskId, previewDocId);

  const taskData = task.data;
  useEffect(() => {
    if (!taskData) return;
    if (!titleEdited) setDocTitle(taskData.title.slice(0, 100));
    if (!textEdited && taskData.description) setDocText(taskData.description);
  }, [taskData, titleEdited, textEdited]);

  const notConfigured = isNotConfigured(linksQuery.error);
  const links = linksQuery.data ?? [];
  const defaultCollectionId = settings.defaultCollectionId ?? "";
  const effectiveCollectionId = collectionId || defaultCollectionId;
  const results = search.data?.results ?? [];

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim()) return;
    setSearched(true);
    search.mutate(query.trim(), {
      onError: () => toast.error(t("search.error")),
    });
  };

  const handleAttach = (doc: LinkedDoc) => {
    attach.mutate(doc, {
      onSuccess: () => {
        toast.success(t("toast.linked"));
        search.reset();
        setSearched(false);
        setQuery("");
      },
      onError: () => toast.error(t("toast.saveError")),
    });
  };

  const handleRemove = (docId: string) => {
    remove.mutate(docId, {
      onSuccess: () => {
        toast.success(t("toast.unlinked"));
        if (previewDocId === docId) setPreviewDocId(null);
      },
      onError: () => toast.error(t("toast.saveError")),
    });
  };

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    const title = docTitle.trim();
    if (!title) return;
    create.mutate(
      {
        title,
        text: docText,
        ...(effectiveCollectionId
          ? { collectionId: effectiveCollectionId }
          : {}),
        publish: effectiveCollectionId ? publish : false,
      },
      {
        onSuccess: () => {
          toast.success(t("create.success"));
          setShowCreate(false);
          setPreviewDocId(null);
        },
        onError: () => toast.error(t("create.error")),
      },
    );
  };

  if (linksQuery.isPending) {
    return <Skeleton className="kop-skeleton" />;
  }

  return (
    <div className="kop-panel">
      <div className="kop-header">
        <span className="kop-title">{t("panel.title")}</span>
        {links.length > 0 ? <Badge>{links.length}</Badge> : null}
      </div>

      {notConfigured ? (
        <p className="kop-muted">{t("panel.notConfigured")}</p>
      ) : linksQuery.isError ? (
        <p className="kop-error">{t("panel.loadError")}</p>
      ) : (
        <>
          {links.length === 0 ? (
            <p className="kop-muted">{t("panel.empty")}</p>
          ) : (
            <ul className="kop-links">
              {links.map((doc) => (
                <li key={doc.id} className="kop-link-item">
                  <div className="kop-link-row">
                    <a
                      className="kop-link"
                      href={doc.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {doc.title}
                    </a>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-pressed={previewDocId === doc.id}
                      aria-label={t("panel.preview")}
                      onClick={() =>
                        setPreviewDocId(previewDocId === doc.id ? null : doc.id)
                      }
                    >
                      {previewDocId === doc.id
                        ? t("panel.hidePreview")
                        : t("panel.preview")}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-label={t("panel.remove", { title: doc.title })}
                      disabled={remove.isPending}
                      onClick={() => handleRemove(doc.id)}
                    >
                      ×
                    </Button>
                  </div>

                  {previewDocId === doc.id ? (
                    <div className="kop-preview-wrap">
                      {preview.isPending ? (
                        <span className="kop-inline-spinner">
                          <Spinner />
                        </span>
                      ) : preview.isError || !preview.data ? (
                        <p className="kop-error">
                          {t("panel.previewLoadError")}
                        </p>
                      ) : (
                        <>
                          <MarkdownPreview text={preview.data.text} />
                          {preview.data.truncated ? (
                            <p className="kop-muted">
                              {t("panel.previewTruncated")}
                            </p>
                          ) : null}
                          <a
                            className="kop-link kop-open"
                            href={preview.data.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {t("panel.openInOutline")}
                          </a>
                        </>
                      )}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleSearch} className="kop-search">
            <label className="kop-sr-only" htmlFor="kop-search-input">
              {t("search.label")}
            </label>
            <Input
              id="kop-search-input"
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("search.placeholder")}
              className="kop-search-input"
            />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              disabled={search.isPending || !query.trim()}
            >
              {search.isPending ? t("search.searching") : t("search.find")}
            </Button>
          </form>

          {search.isPending ? (
            <span className="kop-inline-spinner">
              <Spinner />
            </span>
          ) : null}

          {searched && !search.isPending && results.length === 0 ? (
            <p className="kop-muted">{t("search.noResults")}</p>
          ) : null}

          {results.length > 0 ? (
            <div className="kop-results">
              {results.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  className="kop-result"
                  aria-label={t("search.attach", { title: doc.title })}
                  disabled={attach.isPending}
                  onClick={() =>
                    handleAttach({
                      id: doc.id,
                      title: doc.title,
                      url: doc.url,
                    })
                  }
                >
                  <span className="kop-result-title">+ {doc.title}</span>
                  {doc.snippet ? (
                    <span className="kop-result-snippet">{doc.snippet}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}

          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={showCreate}
            onClick={() => setShowCreate((value) => !value)}
          >
            {t("create.toggle")}
          </Button>

          {showCreate ? (
            <form onSubmit={handleCreate} className="kop-create">
              <label className="kop-field">
                <span>{t("create.titleLabel")}</span>
                <Input
                  type="text"
                  value={docTitle}
                  maxLength={100}
                  onChange={(event) => {
                    setTitleEdited(true);
                    setDocTitle(event.target.value);
                  }}
                />
              </label>

              <label className="kop-field">
                <span>{t("create.textLabel")}</span>
                <textarea
                  className="kop-textarea"
                  value={docText}
                  rows={5}
                  onChange={(event) => {
                    setTextEdited(true);
                    setDocText(event.target.value);
                  }}
                />
              </label>

              <label className="kop-field">
                <span>{t("create.collectionLabel")}</span>
                <select
                  className="kop-select"
                  value={collectionId}
                  onChange={(event) => setCollectionId(event.target.value)}
                >
                  <option value="">
                    {defaultCollectionId
                      ? t("create.collectionDefault")
                      : t("create.collectionNone")}
                  </option>
                  {(collections.data ?? []).map((collection) => (
                    <option key={collection.id} value={collection.id}>
                      {collection.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="kop-checkbox">
                <input
                  type="checkbox"
                  checked={publish}
                  disabled={!effectiveCollectionId}
                  onChange={(event) => setPublish(event.target.checked)}
                />
                <span>{t("create.publish")}</span>
              </label>

              <Button
                type="submit"
                size="sm"
                disabled={create.isPending || !docTitle.trim()}
              >
                {create.isPending ? t("create.creating") : t("create.submit")}
              </Button>
            </form>
          ) : null}
        </>
      )}
    </div>
  );
}
