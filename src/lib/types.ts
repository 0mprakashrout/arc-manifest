export type ContentKind = "blog" | "video" | "external";

export interface ContentItem {
  slug: string;
  url: string;
  title: string;
  kind: ContentKind;
  author?: string;
  date?: string;
  tags: string[];
  image?: string;
}

export interface CatalogResponse {
  items: ContentItem[];
  fetchedAt: string;
  method: "browser" | "fetch";
}
