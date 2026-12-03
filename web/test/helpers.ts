import { getPostBySlug, getRecentPosts, type PostRow } from "../lib/posts.ts";

/**
 * The DB-gated tests run against whatever the connected publication has
 * published, so they look their fixtures up instead of hardcoding slugs.
 * `inSeries` picks a post that belongs to a series.
 */
export async function findPublishedPost(opts: { inSeries?: boolean } = {}): Promise<PostRow> {
  for (const listed of await getRecentPosts(50)) {
    const post = await getPostBySlug(listed.slug);
    if (post && (!opts.inSeries || post.series)) return post;
  }
  throw new Error(
    opts.inSeries
      ? "These tests need at least one published post that belongs to a series."
      : "These tests need at least one published post.",
  );
}
