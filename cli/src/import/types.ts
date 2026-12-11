// cli/src/import/types.ts
import { ValidationError } from "../errors.js";

export type Article = {
  platform: "substack" | "generic";
  url: string;
  title: string;
  subtitle?: string;
  description?: string;
  /** ISO date the post was first published, when the page says. */
  date?: string;
  slug: string;
  coverImage?: string;
  /** The article's HTML: the writing only, addresses made absolute. */
  bodyHtml: string;
  /** Things left out of the post, in plain words, for the report. */
  dropped: string[];
};

/** A problem the writer can act on, with a code the caller can react to. */
export class ImportError extends ValidationError {
  constructor(message: string, readonly code: "no-article" | "paywalled" | "not-html" | "bad-url") {
    super(message);
  }
}

/** What a platform adapter knows about its own pages. */
export type Adapter = {
  platform: Article["platform"];
  matches(document: any, url: URL): boolean;
  /** The element holding the writing, or null if this page doesn't have one. */
  body(document: any): any | null;
  subtitle?(document: any): string | undefined;
  /** Throws ImportError("paywalled") for a paid-only post. */
  checkAccess?(document: any): void;
  /** Platform-specific tidying of the body before the generic cleaning. */
  tidy?(body: any, url: URL, dropped: string[]): void;
  slug?(url: URL): string | undefined;
};
