// Counts the words a reader sees in a post body: link text but not URLs,
// no images, directive lines or HTML tags. Pure, so it runs in the browser.
const DIRECTIVE_LINE = /^\s*:{2,}[\w-]*(\{.*\})?\s*$/gm;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const LINK = /\[([^\]]*)\]\([^)]*\)/g;
const HTML_TAG = /<[^>]+>/g;
const URL = /\bhttps?:\/\/\S+/g;
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

export function countWords(markdown: string): number {
  const text = markdown
    .replace(DIRECTIVE_LINE, " ")
    .replace(IMAGE, " ")
    .replace(LINK, "$1")
    .replace(HTML_TAG, " ")
    .replace(URL, " ");
  return text.match(WORD)?.length ?? 0;
}
