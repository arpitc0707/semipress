// cli/src/import/adapters/substack.ts
// Substack's pages: where the writing sits, what to drop, how its images work.
import { ImportError, type Adapter } from "../types.js";

const text = (el: any) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

export const substack: Adapter = {
  platform: "substack",
  matches(document, url) {
    return (
      /(^|\.)substack\.com$/.test(url.hostname) ||
      !!document.querySelector(".available-content") ||
      /substackcdn\.com\/image/.test(document.documentElement.outerHTML)
    );
  },
  body: (document) => document.querySelector(".available-content .body.markup") ?? document.querySelector(".available-content"),
  subtitle(document) {
    const el = document.querySelector("h3.subtitle");
    return el ? text(el) || undefined : undefined;
  },
  checkAccess(document) {
    const paywall = document.querySelector(".paywall, .paywall-jump");
    if (paywall || /"isAccessibleForFree"\s*:\s*false/.test(document.documentElement.outerHTML)) {
      throw new ImportError(
        "This post is for paid subscribers, so only a preview can be read. Choose one of your free posts instead.",
        "paywalled",
      );
    }
  },
  slug(url) {
    return url.pathname.match(/^\/p\/([^/]+)/)?.[1];
  },
  tidy(body, _url, dropped) {
    // Buttons ("Share", "Subscribe now", ...) are Substack's, not the writing.
    for (const el of [...body.querySelectorAll("p.button-wrapper, .button-wrapper")]) {
      dropped.push(`Button "${text(el)}"`);
      el.remove();
    }
    for (const el of [...body.querySelectorAll(".subscription-widget-wrap, .subscription-widget, .subscribe-widget")]) {
      dropped.push("Subscribe form");
      el.remove();
    }
    // Headings carry a hidden "copy link" control.
    for (const el of body.querySelectorAll(".header-anchor-parent, .header-anchor")) el.remove();
    // A captioned image becomes an image, then its caption as an italic line.
    for (const box of [...body.querySelectorAll(".captioned-image-container, figure")]) {
      if (!box.parentNode) continue;
      const img = box.querySelector("img");
      if (!img) continue;
      let src = "";
      try {
        src = JSON.parse(img.getAttribute("data-attrs") ?? "{}").src ?? "";
      } catch {
        /* fall back to the img's own address */
      }
      const doc = box.ownerDocument;
      const p = doc.createElement("p");
      const clean = doc.createElement("img");
      clean.setAttribute("src", src || img.getAttribute("src") || "");
      clean.setAttribute("alt", img.getAttribute("alt") || "");
      p.append(clean);
      const caption = box.querySelector("figcaption");
      const captionText = caption ? text(caption) : "";
      const replacement = [p];
      if (captionText) {
        const c = doc.createElement("p");
        const em = doc.createElement("em");
        em.textContent = captionText;
        c.append(em);
        replacement.push(c);
      }
      box.replaceWith(...replacement);
    }
  },
};
