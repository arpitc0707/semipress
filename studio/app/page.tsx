import { GitStatus } from "@/components/GitStatus";
import { Header } from "@/components/Header";
import { PublishButton } from "@/components/PublishButton";
import { PostList } from "@/components/PostList";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <Header>
        <GitStatus />
        <PublishButton />
      </Header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <PostList />
      </main>
    </>
  );
}
