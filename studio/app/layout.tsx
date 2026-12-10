import type { Metadata } from "next";
import { Source_Serif_4, Inter } from "next/font/google";
import "./globals.css";
import { PublicationFonts } from "@/components/PublicationFonts";
import { PanelsProvider } from "@/components/PanelsContext";
import { navPanels } from "@/lib/extensions";

// Same fonts and CSS variables as web/app/layout.tsx, so the preview matches the site.
const sourceSerif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = { title: "Semipress Studio" };
// Every screen reads the content folder (the header's extension panels included).
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const panels = await navPanels();
  return (
    <html lang="en" className={`${sourceSerif.variable} ${inter.variable}`}>
      <body className="studio-ui">
        <PublicationFonts />
        <PanelsProvider panels={panels}>{children}</PanelsProvider>
      </body>
    </html>
  );
}
