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

export type LinksResponse = { links: LinkedDoc[] };

export type SearchResponse = { results: SearchResult[] };

export type CollectionsResponse = { collections: OutlineCollection[] };

export type CreateResponse = { doc: LinkedDoc; links: LinkedDoc[] };

export type PreviewResponse = LinkedDoc & {
  text: string;
  updatedAt?: string;
  truncated: boolean;
};

export type OutlinePublicSettings = {
  baseUrl?: string;
  defaultCollectionId?: string;
};
