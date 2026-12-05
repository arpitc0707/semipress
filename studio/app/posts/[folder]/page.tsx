import { getSchema } from "@semipress/cli/lib";
import { getContentDir } from "@/lib/config";
import { listSeries } from "@/lib/series";
import { PostEditor } from "@/components/editor/PostEditor";

export const dynamic = "force-dynamic";

export default async function EditorPage({ params }: { params: Promise<{ folder: string }> }) {
  const { folder } = await params;
  const fields = getSchema().post.frontmatter;
  const seriesOptions = await listSeries(getContentDir());
  return <PostEditor folder={folder} fields={fields} seriesOptions={seriesOptions} />;
}
