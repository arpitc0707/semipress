"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

// Post titles in the Studio (font-serif) use the publication's own heading
// font from site.yml's theme, so your writing looks like your publication
// while the Studio's interface stays in the system font. Only the heading
// font is taken: the Studio keeps its own colours. Without a theme heading
// font, the built-in serif stays.
export function headingFontCss(themeCss: string): string {
  const stack = /--font-serif:([^;}]+)/.exec(themeCss)?.[1];
  if (!stack) return "";
  const faces = themeCss.match(/@font-face\{[^}]*\}/g) ?? [];
  return [...faces, `:root{--font-serif:${stack}}`].join("\n");
}

export function PublicationFonts() {
  const [css, setCss] = useState("");
  useEffect(() => {
    api<{ css: string }>("/api/site/preview", { method: "POST", body: "{}" })
      .then((r) => setCss(headingFontCss(r.css)))
      .catch(() => setCss(""));
  }, []);
  return css ? <style>{css}</style> : null;
}
