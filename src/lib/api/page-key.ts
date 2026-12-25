import { cleanPage } from "./public-reference";

/** One name for a page, however its address was typed: no scheme, "www.", tracking or last slash. */
export function pageKey(address: string): string {
  const url = new URL(cleanPage(address));
  return url.host.replace(/^www\./, "") + url.pathname.replace(/\/+$/, "") + url.search;
}
