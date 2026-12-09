// The Status choices for a post. No blank choice: a post without a status is a
// draft. "scheduled" is only offered to a file that already says it, since
// nothing publishes a scheduled post yet (it stays off the site, like a draft).
export const statusOptions = (value: unknown): string[] =>
  value === "scheduled" ? ["draft", "scheduled", "published"] : ["draft", "published"];

export const statusValue = (value: unknown): string => (typeof value === "string" && value ? value : "draft");
