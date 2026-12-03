import type { ListPost } from "@/lib/post-list";

export function PostListItem({
  post,
  partNumber,
}: {
  post: ListPost;
  partNumber?: number;
}) {
  const formattedDate = new Date(post.publishedAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const blurb = post.summary ?? post.description;

  return (
    <li className="py-4">
      <a href={`/p/${post.slug}`} className="font-serif text-xl font-semibold hover:text-accent">
        {partNumber !== undefined ? `${partNumber}. ` : ""}
        {post.title}
      </a>
      {blurb && <p className="mt-1 text-sm text-muted">{blurb}</p>}
      <p className="mt-1 text-xs text-muted">{formattedDate}</p>
    </li>
  );
}
