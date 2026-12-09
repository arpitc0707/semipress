import type { Metadata } from "next";
import { Source_Serif_4, Inter } from "next/font/google";
import "./globals.css";
import { PublicationFonts } from "@/components/PublicationFonts";

// Same fonts and CSS variables as web/app/layout.tsx, so the preview matches the site.
const sourceSerif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = { title: "Semipress Studio" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sourceSerif.variable} ${inter.variable}`}>
      <body className="studio-ui">
        <PublicationFonts />
        {children}
      </body>
    </html>
  );
}
