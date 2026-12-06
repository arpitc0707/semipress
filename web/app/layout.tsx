import type { Metadata } from "next";
import { Source_Serif_4, Inter } from "next/font/google";
import { DEFAULT_HOME_LABEL, getSiteSettings } from "@/lib/site";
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

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  const siteTitle = settings?.siteTitle;
  return {
    title: siteTitle ? { default: siteTitle, template: `%s | ${siteTitle}` } : undefined,
    description: settings?.description ?? undefined,
    icons: settings?.faviconUrl ? { icon: settings.faviconUrl } : undefined,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings();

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
