import { notFound } from "next/navigation";
import { fallbackToPreviousSite } from "@/lib/fallback-redirect";

// Substack-style section addresses (/s/<section>) have no page here: they go
// to the previous site when one is set, otherwise home.
export const revalidate = 300;

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  await fallbackToPreviousSite(`/s/${section}`);
  notFound();
}
