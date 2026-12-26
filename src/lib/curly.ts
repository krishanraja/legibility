/**
 * Typographer's quotes for words shown on a page. The stored text keeps the plain marks, so the
 * Markdown copies, the feeds and the page data stay as they were written. Never use it on code.
 */
export function curly(text: string): string {
  return text
    .replace(/(^|[\s([{\u2018\u201c/])"/g, "$1\u201c")
    .replace(/"/g, "\u201d")
    .replace(/(^|[\s([{\u201c/])'(?=\S)/g, "$1\u2018")
    .replace(/'/g, "\u2019");
}
