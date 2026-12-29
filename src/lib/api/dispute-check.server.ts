// The free agent-dispute readiness check. It compares what a person can see with what an agent
// can take, keeps robots.txt as a second signal, and seals one snapshot when the clock answers.
import { APP_ORIGIN } from "@/config/product";
import { requestJson } from "./bounded-json";
import { captureFacts, DISPUTE_LIMITS } from "./capture-facts";
import { sealCapture } from "./capture.server";
import { classify } from "./readability";
import { isPublicPage, publicReference } from "./public-reference";
import { createLimiter, HOMEPAGE_CHECKS_PER_MINUTE, limitPublicRequest } from "./rate-limit";
import { readPermittedPage } from "./permitted-page";

const limiter = createLimiter(HOMEPAGE_CHECKS_PER_MINUTE, 60_000);

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", date: new Date().toUTCString() },
  });
}

function addressOf(raw: string): { url: string } | { error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { error: "Please enter a shop page or a web address." };
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (isPublicPage(withScheme)) return { url: publicReference(withScheme) };
  return { error: "Please enter a public shop page." };
}

/** POST /api/dispute. Also used by the rewritten /api/check when a page address is sent. */
export async function handleDisputeCheck(request: Request): Promise<Response> {
  const limited = limitPublicRequest(limiter, request, "checks");
  if (limited) return limited;
  let payload: { url?: unknown; domain?: unknown };
  try {
    payload = (await requestJson(request)) as { url?: unknown; domain?: unknown };
  } catch (error) {
    if (error instanceof RangeError) return json({ error: "bad_request" }, 413);
    return json({ error: "bad_request", message: "Send JSON." }, 400);
  }
  const typed =
    typeof payload?.url === "string"
      ? payload.url
      : typeof payload?.domain === "string"
        ? payload.domain
        : null;
  if (!typed) return json({ error: "bad_request", message: "Please enter a shop page." }, 400);
  const target = addressOf(typed);
  if ("error" in target) return json({ error: "bad_url", message: target.error }, 422);

  const sealed = await sealCapture(target.url, "check");
  if (!sealed.ok) {
    if (sealed.error === "clock_unavailable" || sealed.error === "not_kept") {
      try {
        const res = await readPermittedPage(target.url, {
          signal: AbortSignal.timeout(12_000),
          headers: { accept: "text/html,application/xhtml+xml" },
        });
        const facts = captureFacts(res.body);
        const classified = classify(res.status, res.body, false);
        return json({
          page: target.url,
          seen: facts.seen,
          agent: facts.agent,
          disputes: facts.disputes,
          robots: {
            allowed: true,
            detail: "robots.txt allowed this read, or the shop has no robots.txt file.",
          },
          homepage: {
            readable: classified.readable,
            reason: classified.reason,
            detail: classified.detail,
          },
          snapshot: null,
          seal_error: sealed.message,
          limits: DISPUTE_LIMITS,
        });
      } catch {
        // The comparison could not be made either, so the seal error is the answer.
      }
    }
    let homepage: { readable: boolean; reason: string | null; detail: string } | null = null;
    try {
      const res = await readPermittedPage(target.url, {
        signal: AbortSignal.timeout(12_000),
        headers: { accept: "text/html,application/xhtml+xml" },
      });
      const classified = classify(res.status, res.body, false);
      homepage = {
        readable: classified.readable,
        reason: classified.reason,
        detail: classified.detail,
      };
    } catch {
      homepage = null;
    }
    return json(
      {
        error: sealed.error,
        message: sealed.message,
        robots: { detail: sealed.message },
        homepage,
        limits: DISPUTE_LIMITS,
      },
      sealed.error === "clock_unavailable" || sealed.error === "not_kept" ? 503 : 422,
    );
  }
  return json({
    page: target.url,
    seen: sealed.facts.seen,
    agent: sealed.facts.agent,
    disputes: sealed.facts.disputes,
    robots: sealed.robots,
    snapshot: {
      id: sealed.id,
      url: sealed.url,
      sha256: sealed.sha256,
      stamped_at: sealed.stamped_at,
      html: `${sealed.url}`,
      json: `${APP_ORIGIN}/api/evidence/${sealed.id}`,
    },
    limits: DISPUTE_LIMITS,
  });
}
