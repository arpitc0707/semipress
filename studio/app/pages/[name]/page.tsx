import { getSchema } from "@semipress/cli/lib";
import { PostEditor } from "@/components/editor/PostEditor";

export const dynamic = "force-dynamic";

export default async function PageEditorPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return <PostEditor kind="page" folder={name} fields={getSchema().page.frontmatter} seriesOptions={[]} />;
}
