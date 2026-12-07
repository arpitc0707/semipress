import { getSchema } from "@semipress/cli/lib";
import { SeriesEditor } from "@/components/series/SeriesEditor";

export const dynamic = "force-dynamic";

export default async function SeriesEditorPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return <SeriesEditor name={name} fields={getSchema().series.fields} />;
}
