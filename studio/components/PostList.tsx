"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { relativeTime } from "@/lib/relative-time";
import { NewPostDialog } from "./NewPostDialog";

type PostSummary = {
  folder: string;
  title: string;
  slug: string;
  status: string;
  series: string | null;
  seriesTitle: string | null;
  seriesOrder: number | null;
  updatedAt: string;
  error?: string;
};

// Grouped by status, drafts first since that's where the work is. A group
// other than Drafts and Published shows only when it has posts.
const GROUPS = [
  { status: "invalid", label: "Can't be read", alwaysShow: false },
  { status: "draft", label: "Drafts", alwaysShow: true },
  { status: "scheduled", label: "Scheduled", alwaysShow: false },
  { status: "published", label: "Published", alwaysShow: true },
] as const;

const groupOf = (status: string) => (GROUPS.some((g) => g.status === status) ? status : "draft");

function PostRow({ post, partsInSeries }: { post: PostSummary; partsInSeries: number }) {
  const seriesLine = post.seriesTitle
    ? post.seriesOrder !== null
      ? `Part ${post.seriesOrder} of ${partsInSeries} · ${post.seriesTitle}`
      : post.seriesTitle
    : null;
  return (
    <li>
      <Link
        href={`/posts/${post.folder}`}
        className="group -mx-3 flex items-baseline justify-between gap-6 rounded-lg px-3 py-3.5 transition-colors hover:bg-ink/[0.035]"
      >
        <div className="min-w-0">
          <div className="font-serif text-[19px] font-semibold leading-snug text-ink">{post.title}</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 text-[13px] text-muted">
            {seriesLine && <span>{seriesLine}</span>}
            {post.slug && <span className="font-mono text-xs opacity-0 transition-opacity group-hover:opacity-100">/p/{post.slug}</span>}
          </div>
          {post.error && <div className="mt-1 text-xs text-red-700">{post.error}</div>}
        </div>
        <time dateTime={post.updatedAt} title={`Edited ${new Date(post.updatedAt).toLocaleString()}`} className="shrink-0 text-[13px] text-muted">
          {relativeTime(post.updatedAt)}
        </time>
      </Link>
    </li>
  );
}

export function PostList() {
  const [posts, setPosts] = useState<PostSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api<{ posts: PostSummary[] }>("/api/posts")
      .then((r) => setPosts(r.posts))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Posts</h1>
          {posts && posts.length > 0 && <p className="mt-1 text-sm text-muted">{posts.length === 1 ? "1 post" : `${posts.length} posts`}</p>}
        </div>
        <button onClick={() => setCreating(true)} className="rounded-md bg-accent px-3.5 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-accent/90">
          New post
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {posts === null && !error && <p className="text-sm text-muted">Loading…</p>}
      {posts?.length === 0 && <p className="text-sm text-muted">No posts yet. Choose New post to start one.</p>}
      {posts && posts.length > 0 && (
        <div className="space-y-10">
          {GROUPS.map((group) => {
            const items = posts.filter((p) => groupOf(p.status) === group.status);
            if (!items.length && !group.alwaysShow) return null;
            return (
              <section key={group.status} aria-labelledby={`group-${group.status}`}>
                <h2 id={`group-${group.status}`} className="mb-2 flex items-baseline gap-2 border-b border-ink/10 pb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                  {group.label}
                  <span className="font-normal tabular-nums">{items.length}</span>
                </h2>
                {items.length ? (
                  <ul>
                    {items.map((p) => (
                      <PostRow key={p.folder} post={p} partsInSeries={posts.filter((o) => o.series === p.series).length} />
                    ))}
                  </ul>
                ) : (
                  <p className="py-3 text-sm text-muted">{group.status === "draft" ? "No drafts. Choose New post to start one." : "Nothing published yet."}</p>
                )}
              </section>
            );
          })}
        </div>
      )}
      {creating && <NewPostDialog onClose={() => setCreating(false)} />}
    </section>
  );
}
