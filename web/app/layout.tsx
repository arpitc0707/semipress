import type { Metadata } from "next";
import { Source_Serif_4, Inter } from "next/font/google";
import { DEFAULT_HOME_LABEL, getSiteSettings } from "@/lib/site";
import { socialMetadata } from "@/lib/social";
import { Navbar } from "@/components/nav/Navbar";
import { Footer } from "@/components/Footer";
import "./globals.css";

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// The layout wraps every page, so a failed settings load (database down)
// falls back to the neutral defaults instead of taking the whole site down;
// the page itself then shows app/error.tsx. global-error.tsx is the last resort.
async function loadSettings() {
  try {
    return await getSiteSettings();
  } catch (error) {
    console.error("Couldn't load the site settings; using the defaults.", error);
    return null;
  }
}

const pick = ({ openGraph, twitter }: Metadata): Metadata => ({ openGraph, twitter });

export async function generateMetadata(): Promise<Metadata> {
  const settings = await loadSettings();
  const siteTitle = settings?.siteTitle;
  return {
    // site_url makes canonical and preview addresses absolute; without it
    // Next.js uses the deploy's own address.
    metadataBase: settings?.siteUrl ? new URL(settings.siteUrl) : undefined,
    title: siteTitle ? { default: siteTitle, template: `%s | ${siteTitle}` } : undefined,
    description: settings?.description ?? undefined,
    icons: settings?.faviconUrl ? { icon: settings.faviconUrl } : undefined,
    // Defaults for pages that set none (each page passes its own path).
    ...(settings ? pick(socialMetadata(settings, { path: "/" })) : {}),
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await loadSettings();

  return (
    <html lang="en" className={`${sourceSerif.variable} ${inter.variable}`}>
      {settings?.themeCss ? (
        <head>
          {/* The theme from site.yml, built by `semi publish` from validated
              values only. Unlayered, so it overrides the defaults in globals.css. */}
          <style id="theme" dangerouslySetInnerHTML={{ __html: settings.themeCss.replace(/</g, "\\3c ") }} />
        </head>
      ) : null}
      <body className="flex min-h-screen flex-col">
        <Navbar
          siteTitle={settings?.siteTitle ?? null}
          nav={settings?.nav ?? []}
          homeLabel={settings?.homeLabel ?? DEFAULT_HOME_LABEL}
          logoUrl={settings?.logoUrl ?? null}
          iconUrl={settings?.iconUrl ?? null}
        />
        <main className="flex-1">{children}</main>
        <Footer copyright={settings?.footer.copyright ?? null} links={settings?.footer.links ?? []} />
      </body>
    </html>
  );
}
