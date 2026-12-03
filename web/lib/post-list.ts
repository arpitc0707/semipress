export const POST_LIST_COLUMNS =
  "slug, title, summary, description, published_at, created_at";

export type PostListRow = {
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  published_at: string | null;
  created_at: string;
};

export type ListPost = {
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  publishedAt: string;
};

export function toListPost(row: PostListRow): ListPost {
  return {
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    description: row.description,
    publishedAt: row.published_at ?? row.created_at,
  };
}
