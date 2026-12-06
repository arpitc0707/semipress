import { DEFAULT_COLORS, DEFAULT_FONT_NAMES } from "@semipress/cli/lib";
import { ThemeEditor } from "@/components/site/ThemeEditor";

export const dynamic = "force-dynamic";

export default function SitePage() {
  return <ThemeEditor defaultColors={DEFAULT_COLORS} defaultFonts={DEFAULT_FONT_NAMES} />;
}
