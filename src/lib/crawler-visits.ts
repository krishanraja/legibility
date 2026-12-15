/**
 * AI crawler visit counts, reported to Control Center.
 *
 * When a known AI crawler or assistant fetches a page, the host, the path and a short bot slug
 * are posted to the growth ingest, so the fleet can count which assistants read which pages.
 * Counts only: never the IP, the full user agent, the query string or a cookie.
 *
 * The response is never changed, delayed or blocked by this. The post is fire-and-forget
 * through waitUntil where the runtime offers it, and every error is swallowed. With
 * AEO_CRAWLER_TOKEN unset, nothing is sent at all.
 *
 * The table is the fleet contract, checked in this order, first match wins. Google-Extended is
 * a robots.txt token only and never appears in a user agent, so it is not counted.
 */

export const CRAWLER_INGEST_URL = "https://controlcenter.krishraja.com/api/growth/crawler-visits";

export const BOT_RULES: ReadonlyArray<readonly [slug: string, needles: readonly string[]]> = [
  ["oai-searchbot", ["OAI-SearchBot"]],
  ["chatgpt-user", ["ChatGPT-User"]],
  ["gptbot", ["GPTBot"]],
  ["claude-searchbot", ["Claude-SearchBot"]],
  ["claude-user", ["Claude-User"]],
  ["claudebot", ["ClaudeBot"]],
  ["perplexity-user", ["Perplexity-User"]],
  ["perplexitybot", ["PerplexityBot"]],
  ["bytespider", ["Bytespider"]],
  ["applebot", ["Applebot"]],
  ["meta-externalagent", ["meta-externalagent"]],
  ["ccbot", ["CCBot"]],
  ["deepseekbot", ["DeepSeek"]],
  ["xai", ["xAI", "Grok"]],
  ["mistral", ["MistralAI-User"]],
  ["duckassist", ["DuckAssistBot"]],
];

/** The bot slug for a user agent, or null when it is not a counted AI crawler. */
export function classifyBot(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const ua = userAgent.toLowerCase();
  for (const [slug, needles] of BOT_RULES) {
    if (needles.some((n) => ua.includes(n.toLowerCase()))) return slug;
  }
  return null;
}

const MAX_PATH = 300;

/**
 * Whether a path is a page worth counting: an HTML page (no extension) or a .md or .txt file.
 * Never the API, build assets, images, fonts, scripts or styles.
 */
export function isCountedPath(pathname: string): boolean {
  if (pathname.startsWith("/api/") || pathname === "/api") return false;
  if (pathname.startsWith("/assets/") || pathname.startsWith("/_")) return false;
  const last = pathname.slice(pathname.lastIndexOf("/") + 1);
  const dot = last.lastIndexOf(".");
  if (dot === -1) return true;
  const ext = last.slice(dot + 1).toLowerCase();
  return ext === "md" || ext === "txt";
}

export type CrawlerVisit = { host: string; path: string; bot: string };

/** The visit to report for a request, or null when there is nothing to count. */
export function crawlerVisit(request: Request): CrawlerVisit | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const bot = classifyBot(request.headers.get("user-agent"));
  if (!bot) return null;
  const url = new URL(request.url);
  if (!isCountedPath(url.pathname)) return null;
  return {
    // URL.hostname is already lowercase and carries no port.
    host: url.hostname,
    path: url.pathname.slice(0, MAX_PATH),
    bot,
  };
}

export type CrawlerVisitDeps = {
  env: Record<string, string | undefined>;
  fetch?: typeof fetch;
  waitUntil?: (promise: Promise<unknown>) => void;
};

/**
 * Post the visit, if there is one, without waiting for it. Never throws and never returns a
 * promise the caller has to await.
 */
export function reportCrawlerVisit(request: Request, deps: CrawlerVisitDeps): void {
  try {
    const token = deps.env.AEO_CRAWLER_TOKEN;
    if (!token) return;
    const visit = crawlerVisit(request);
    if (!visit) return;
    const doFetch = deps.fetch ?? fetch;
    const sent = Promise.resolve()
      .then(() =>
        doFetch(deps.env.AEO_CRAWLER_URL || CRAWLER_INGEST_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(visit),
        }),
      )
      .then(
        () => undefined,
        () => undefined,
      );
    deps.waitUntil?.(sent);
  } catch {
    /* counting must never affect the page */
  }
}

/**
 * The runtime's waitUntil, wherever it is offered: on the request (Nitro sets it on Vercel),
 * on the handler context, or in Vercel's request context (what @vercel/functions reads).
 */
export function findWaitUntil(
  request: unknown,
  ctx: unknown,
): ((promise: Promise<unknown>) => void) | undefined {
  const fromRequest = (request as { waitUntil?: unknown } | null)?.waitUntil;
  if (typeof fromRequest === "function") return fromRequest.bind(request);
  const fromCtx = (ctx as { waitUntil?: unknown } | null)?.waitUntil;
  if (typeof fromCtx === "function") return fromCtx.bind(ctx);
  const vercel = (globalThis as Record<symbol, unknown>)[Symbol.for("@vercel/request-context")] as
    | { get?: () => { waitUntil?: unknown } | undefined }
    | undefined;
  const fromVercel = vercel?.get?.()?.waitUntil;
  if (typeof fromVercel === "function") return fromVercel as (p: Promise<unknown>) => void;
  return undefined;
}
