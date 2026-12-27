// Plain pages, written as text. Anything put into one is escaped unless it is already a page part.
export class Html {
  constructor(readonly text: string) {}
  toString() {
    return this.text;
  }
}

type Part = Html | string | number | false | null | undefined | readonly Part[];

const MARKS: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const write = (part: Part): string => {
  if (part === false || part === null || part === undefined) return "";
  if (part instanceof Html) return part.text;
  if (Array.isArray(part)) return part.map(write).join("");
  return String(part).replace(/[&<>"']/g, (c) => MARKS[c]!);
};

export const html = (strings: TemplateStringsArray, ...parts: Part[]) =>
  new Html(strings.reduce((out, s, i) => out + s + (i < parts.length ? write(parts[i]) : ""), ""));

/** Text that is already safe: our own styles, scripts and data. Never anything a visitor sent. */
export const raw = (text: string) => new Html(text);

/** Data inside a script tag, which must not be able to close the tag. */
export const data = (value: unknown) => raw(JSON.stringify(value).replace(/</g, "\\u003c"));
