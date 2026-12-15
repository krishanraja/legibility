import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { findWaitUntil, reportCrawlerVisit } from "./lib/crawler-visits";
import { markdownMirrorResponse } from "./lib/markdown-mirror";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"}; try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    // Counts AI crawler visits (host, path, bot slug only). Fire-and-forget: it never changes,
    // delays or blocks the response, swallows every error, and does nothing without
    // AEO_CRAWLER_TOKEN. See src/lib/crawler-visits.ts.
    try {
      reportCrawlerVisit(request, { env: process.env, waitUntil: findWaitUntil(request, ctx) });
    } catch {
      /* counting must never affect the page, findWaitUntil included */
    }
    try {
      // Markdown copies of the answer and /why pages (/answers/<slug>.md and friends). Handled
      // here rather than as routes because /answers/$slug would otherwise claim "<slug>.md".
      const mirror = markdownMirrorResponse(request);
      if (mirror) return mirror;
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
