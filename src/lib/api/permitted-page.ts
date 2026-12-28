import { BOT_UA } from "@/config/product";
import { isAllowedByRobots, usableRobots } from "./readability";
import { NotPublicError, publicFetch } from "./public-fetch";

export class RobotsDisallowedError extends Error {}
export class RobotsUnavailableError extends Error {
  /** The status the site answered with, left out when it gave no whole answer. */
  constructor(
    readonly status?: number,
    cause?: unknown,
  ) {
    super(undefined, { cause });
  }
}
/** The site answered, and not with a whole page. The message says which, in words that can be shown. */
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
      throw new IncompletePageError("it was too long");
    }
    chunks.push(value);
  }
}

/** The whole answer arrived, and it is not text we can read: too long, or not UTF-8. */
const unreadable = (error: unknown) =>
  error instanceof IncompletePageError ||
  (error as { code?: string }).code === "ERR_ENCODING_INVALID_ENCODED_DATA";

/**
 * A site's robots.txt: its text, whether the site has one, and where it was read. `beforeRequest`
 * is asked about every address before it is opened, and may throw to stop there.
 */
export async function readSettings(
  origin: string,
  init: Options,
  beforeRequest?: (url: URL) => Promise<void>,
) {
  let url = `${origin}/robots.txt`;
  const headers = new Headers(init.headers);
  headers.set("accept", "text/plain,*/*;q=0.1");
  let status: number;
  try {
    const res = await publicFetch(url, { ...init, headers }, async (next) => {
      await beforeRequest?.(next);
      url = next.origin + next.pathname;
    });
    status = res.status;
    if (status === 200) {
      const body = await readBody(res, true);
      if (usableRobots(body)) return { rules: body, file: true, url };
    } else {
      await res.body?.cancel();
      if ([204, 404, 410].includes(status)) return { rules: "", file: false, url };
    }
  } catch (error) {
    if (error instanceof NotPublicError) throw error;
    throw new RobotsUnavailableError(unreadable(error) ? 200 : undefined, error);
  }
  throw new RobotsUnavailableError(status);
}

const policy = async (origin: string, init: Options) => (await readSettings(origin, init)).rules;

/** The longest rules times the longest address we compare. Real sites need a small part of this. */
const MOST_COMPARED = 500_000_000;

/** Stop unless the site's rules let us open this page. */
function permit(rules: string, { pathname, search }: URL) {
  const page = pathname + search;
  if (rules.length * page.length > MOST_COMPARED) throw new RobotsUnavailableError(200);
  if (!isAllowedByRobots(rules, page, BOT_UA)) throw new RobotsDisallowedError();
}

/** Check a specific product path before handing it to the separate reader.
 * This request never downloads a second copy of the product page. */
export async function assertPermitted(page: string) {
  const url = new URL(page);
  const rules = await policy(url.origin, {
    signal: AbortSignal.timeout(4000),
    headers: { "user-agent": BOT_UA },
  });
  permit(rules, url);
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
    permit(rules, next);
  });
  const contentType = response.headers.get("content-type");
  // Robot checks are also sent with 202, so only 200 is ever read as a page.
  const why =
    response.status >= 400
      ? null
      : response.status !== 200
        ? `the site answered ${response.status}, which is not a finished page`
        : contentType && !/^(?:text\/html|application\/xhtml\+xml)\s*(?:;|$)/i.test(contentType)
          ? "the answer was not a web page"
          : null;
  if (why) {
    await response.body?.cancel();
    throw new IncompletePageError(why);
  }
  const body = await readBody(response);
  if (response.status === 200 && !body.trim()) throw new IncompletePageError("it was empty");
  return { url, address, status: response.status, body };
}
