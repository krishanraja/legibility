import { BOT_UA } from "@/config/product";
import { isAllowedByRobots } from "./readability";
import { NotPublicError, publicFetch } from "./public-fetch";

export class RobotsDisallowedError extends Error {}
export class RobotsUnavailableError extends Error {}
export class IncompletePageError extends Error {}

type Options = Omit<RequestInit, "redirect"> & { signal: AbortSignal };
const MAX_BYTES = 2_000_000;

// The cap applies to decompressed bytes. Neither a cut-off rule nor half a document
// is evidence. Cancel the stream even if the chunk that crossed the cap was huge.
async function readBody(res: Response, fatal = false): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  let total = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return new TextDecoder("utf-8", { fatal }).decode(Buffer.concat(chunks));
    total += value.length;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new IncompletePageError();
    }
    chunks.push(value);
  }
}

// A policy with a broken agent record or with rules before any group
// cannot establish permission. In particular, never let whitespace matching
// consume the next line's directive as the value of an empty record.
function usablePolicy(body: string) {
  if (body.includes("\0")) return false;
  let agent = false;
  let sitemap = false;
  let content = false;
  for (const raw of body.split(/\r\n?|\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    if (line.startsWith("<") || /^user-agent[ \t]*:[ \t]*$/i.test(line)) return false;
    content = true;
    if (/^user-agent[ \t]*:[ \t]*\S/i.test(line)) agent = true;
    if (/^sitemap[ \t]*:[ \t]*\S/i.test(line)) sitemap = true;
    if (!agent && /^(?:disallow|allow)[ \t]*:/i.test(line)) return false;
  }
  return !content || agent || sitemap;
}

async function policy(origin: string, init: Options) {
  try {
    const headers = new Headers(init.headers);
    headers.set("accept", "text/plain,*/*;q=0.1");
    const res = await publicFetch(origin + "/robots.txt", { ...init, headers });
    if (res.status === 200) {
      const body = await readBody(res, true);
      if (usablePolicy(body)) return body;
    } else {
      await res.body?.cancel();
      if ([204, 404, 410].includes(res.status)) return "";
    }
  } catch (error) {
    if (error instanceof NotPublicError) throw error;
  }
  throw new RobotsUnavailableError();
}

/** Check a specific product path before handing it to the separate reader.
 * This request never downloads a second copy of the product page. */
export async function assertPermitted(page: string) {
  const url = new URL(page);
  const rules = await policy(url.origin, {
    signal: AbortSignal.timeout(4000),
    headers: { "user-agent": BOT_UA },
  });
  if (!isAllowedByRobots(rules, url.pathname + url.search, BOT_UA))
    throw new RobotsDisallowedError();
}

/** Use one deadline and one policy per origin for this read only. Re-evaluate
 * the path on same-site redirects as well as before entering a new origin. */
export async function readPermittedPage(start: string, init: Options) {
  const policies = new Map<string, string>();
  let url = start;
  let address = "";
  const headers = new Headers(init.headers);
  headers.set("user-agent", BOT_UA);
  const options = { ...init, headers };
  const response = await publicFetch(start, options, async (next, verified) => {
    url = next.href;
    address = verified;
    const rules = policies.get(next.origin) ?? (await policy(next.origin, options));
    policies.set(next.origin, rules);
    if (!isAllowedByRobots(rules, next.pathname + next.search, BOT_UA))
      throw new RobotsDisallowedError();
  });
  const contentType = response.headers.get("content-type");
  if (
    response.status < 400 &&
    (response.status !== 200 ||
      (contentType && !/^(?:text\/html|application\/xhtml\+xml)\s*(?:;|$)/i.test(contentType)))
  ) {
    await response.body?.cancel();
    throw new IncompletePageError();
  }
  const body = await readBody(response);
  if (response.status === 200 && !body.trim()) throw new IncompletePageError();
  return { url, address, status: response.status, body };
}
