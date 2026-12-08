"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { NewPostDialog } from "./NewPostDialog";

type PostSummary = {
  folder: string;
  title: string;
  slug: string;
  status: string;
  series: string | null;
  seriesOrder: number | null;
  updatedAt: string;
  error?: string;
};

const STATUS_STYLES: Record<string, string> = {
  published: "bg-green-100 text-green-800",
  scheduled: "bg-amber-100 text-amber-800",
  draft: "bg-neutral-100 text-neutral-700",
  invalid: "bg-red-100 text-red-800",
};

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
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-serif text-2xl font-semibold">Posts</h1>
        <button onClick={() => setCreating(true)} className="rounded bg-accent px-4 py-2 text-sm font-medium text-white">
          New post
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {posts === null && !error && <p className="text-muted">Loading…</p>}
      {posts?.length === 0 && <p className="text-muted">No posts yet. Create your first one.</p>}
      {posts && posts.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted">
            <tr>
              <th className="py-2">Title</th>
              <th>Slug</th>
              <th>Status</th>
              <th>Series</th>
              <th>Edited</th>
            </tr>
          </thead>
          <tbody>
            {posts.map((p) => (
              <tr key={p.folder} className="border-b hover:bg-neutral-50">
                <td className="py-2">
                  <Link href={`/posts/${p.folder}`} className="font-medium hover:underline">
                    {p.title}
                  </Link>
                  {p.error && <span className="ml-2 text-xs text-red-700">{p.error}</span>}
                </td>
                <td className="font-mono text-xs">{p.slug}</td>
                <td>
                  <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[p.status] ?? STATUS_STYLES.draft}`}>{p.status}</span>
                </td>
                <td>
                  {p.series ? (
                    <>
                      <div>{p.series}</div>
                      {p.seriesOrder !== null && (
                        <div className="text-xs text-muted">
                          Part {p.seriesOrder} of {posts.filter((o) => o.series === p.series).length}
                        </div>
                      )}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="text-muted">{new Date(p.updatedAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {creating && <NewPostDialog onClose={() => setCreating(false)} />}
    </section>
  );
}
