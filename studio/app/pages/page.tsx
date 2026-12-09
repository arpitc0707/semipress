import { GitStatus } from "@/components/GitStatus";
import { Header } from "@/components/Header";
import { PublishButton } from "@/components/PublishButton";
import { PageList } from "@/components/pages/PageList";

export const dynamic = "force-dynamic";

export default function PagesTab() {
  return (
    <>
      <Header>
        <GitStatus />
        <PublishButton />
      </Header>
      <main className="mx-auto max-w-3xl px-6 py-10">
        <PageList />
      </main>
    </>
  );
}
