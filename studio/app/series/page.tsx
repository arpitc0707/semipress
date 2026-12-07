import { GitStatus } from "@/components/GitStatus";
import { Header } from "@/components/Header";
import { PublishButton } from "@/components/PublishButton";
import { Tabs } from "@/components/Tabs";
import { SeriesList } from "@/components/series/SeriesList";

export const dynamic = "force-dynamic";

export default function SeriesTab() {
  return (
    <>
      <Header>
        <GitStatus />
        <PublishButton />
      </Header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Tabs active="Series" />
        <SeriesList />
      </main>
    </>
  );
}
