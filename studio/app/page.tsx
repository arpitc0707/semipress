import { Header } from "@/components/Header";
import { PostList } from "@/components/PostList";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <PostList />
      </main>
    </>
  );
}
