import { createFileRoute } from "@tanstack/react-router";
import { requestJson } from "@/lib/api/bounded-json";
import { classify, normaliseDomainInput } from "@/lib/api/readability";
import { signVerdict, type Verdict as SignedVerdict } from "@/lib/api/check-signature";
import { NotPublicError } from "@/lib/api/public-fetch";
import {
  createLimiter,
  limitPublicRequest,
  HOMEPAGE_CHECKS_PER_MINUTE,
} from "@/lib/api/rate-limit";
import {
  IncompletePageError,
  readPermittedPage,
  RobotsDisallowedError,
  RobotsUnavailableError,
} from "@/lib/api/permitted-page";

/**
 * Public domain checker. The front page's primary action points here.
 *
 * This is unauthenticated on purpose: the conversion mechanism is "enter your domain and
 * see what a machine sees", and putting a signup in front of that turns a verdict back
 * into a promise. That makes it a public endpoint which fetches a URL on the caller's
 * behalf, so the guards below are not decoration.
 *
 * It answers honestly in both directions. A domain that reads perfectly is told so
 * plainly. Manufacturing alarm here would be caught within minutes by anyone who checks a
 * site they know, and being citable is worth more than a scary result.
 */

// One deadline covers policy lookup, redirects and the complete response body.
const TIMEOUT_MS = 12_000;

/** Ten checks a minute per address. Shared implementation, see lib/api/rate-limit.ts. */
const limiter = createLimiter(HOMEPAGE_CHECKS_PER_MINUTE, 60_000);

/**
 * Sign the verdict so /api/capture can prove this service issued it.
 *
 * An absent secret means unsigned, and the verdict still goes out: the free checker is what
 * every visitor sees and it keeps working. Only capture, which writes to the record, refuses
 * an unsigned verdict. A misconfigured deploy therefore degrades to "the tool works, the
 * follow-up does not" rather than taking the front page down.
 */
function sign(v: SignedVerdict): string | undefined {
  const secret = process.env.CHECK_SIGNING_SECRET;
  return secret ? signVerdict(v, secret) : undefined;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      // The browser checks the observation against this time. A busy HTTP
      // server can reuse a cached Date from the previous second.
      date: new Date().toUTCString(),
    },
  });
}

export const Route = createFileRoute("/api/check")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const limited = limitPublicRequest(limiter, request, "checks");
        if (limited) return limited;

        let payload: { domain?: unknown };
        try {
          payload = (await requestJson(request)) as { domain?: unknown };
        } catch (error) {
          if (error instanceof RangeError) return json({ error: "bad_request" }, 413);
          return json({ error: "bad_request", message: "Send JSON." }, 400);
        }
        if (typeof payload?.domain !== "string") {
          return json({ error: "bad_request", message: "Please enter your web address." }, 400);
        }

        const target = normaliseDomainInput(payload.domain);
        if ("error" in target) return json({ error: "bad_domain", message: target.error }, 422);

        try {
          const res = await readPermittedPage(target.url, {
            signal: AbortSignal.timeout(TIMEOUT_MS),
            headers: { accept: "text/html,application/xhtml+xml" },
          });
          // No second-opinion path is available inside a serverless function, so a single
          // 403 is reported as inconclusive rather than as a block. The cohort sweep, which
          // can cross-check, is the thing allowed to call a site blocked.
          const classified = classify(res.status, res.body, false);
          // Preserve the requested host for history. Keep the observed host
          // inside the signed evidence, without copying a redirect's query.
          const observed = new URL(res.url).hostname;
          const verdict: SignedVerdict = {
            host: target.host,
            readable: classified.readable,
            reason: classified.reason,
            method: classified.method,
            detail:
              observed === target.host
                ? classified.detail
                : `${classified.detail} (redirected to ${observed})`,
            http_status: res.status,
            checked_at: new Date().toISOString(),
          };
          return json({ ...verdict, signature: sign(verdict) });
        } catch (e) {
          const [reason, detail] = failure(e);
          const verdict: SignedVerdict = {
            host: target.host,
            readable: false,
            reason,
            method: "none",
            detail,
            checked_at: new Date().toISOString(),
          };
          return json({ ...verdict, signature: sign(verdict) });
        }
      },
    },
  },
});

function failure(error: unknown): ["robots_disallowed" | "timeout" | "error", string] {
  if (error instanceof RobotsDisallowedError)
    return [
      "robots_disallowed",
      "robots.txt asks machines to skip this page. We stopped before requesting it.",
    ];
  if (error instanceof RobotsUnavailableError)
    return [
      "error",
      "We could not check robots.txt, so we stopped before reading the page. Try again later.",
    ];
  if (error instanceof NotPublicError)
    return [
      "error",
      "The site leads to an address that is not on the public internet, so we did not read it.",
    ];
  if (error instanceof IncompletePageError)
    return ["error", "We could not read a complete page within the check limits."];
  if (error instanceof Error && /abort|timeout/i.test(error.name))
    return ["timeout", "The site did not answer within 12 seconds."];
  return ["error", "We could not reach the site."];
}
