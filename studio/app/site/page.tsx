import { DEFAULT_COLORS, DEFAULT_FONT_NAMES, getSchema } from "@semipress/cli/lib";
import { SiteEditor } from "@/components/site/SiteEditor";

export const dynamic = "force-dynamic";

export default function SitePage() {
  return <SiteEditor fields={getSchema().site.fields} defaultColors={DEFAULT_COLORS} defaultFonts={DEFAULT_FONT_NAMES} />;
}
