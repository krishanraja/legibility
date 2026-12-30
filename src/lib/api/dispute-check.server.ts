// The free agent-dispute readiness check. It compares what a person can see with what an agent
// can take, keeps robots.txt as a second signal, and seals one snapshot when the clock answers.
import { APP_ORIGIN } from "@/config/product";
import { requestJson } from "./bounded-json";
import { DISPUTE_LIMITS } from "./capture-facts";
import { sealCapture } from "./capture.server";
import { isPublicPage, publicReference } from "./public-reference";
import { createLimiter, HOMEPAGE_CHECKS_PER_MINUTE, limitPublicRequest } from "./rate-limit";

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
  // The page is opened once. When only the clock or the store failed, the facts already read
  // are still the answer, without a snapshot.
  if (!sealed.ok && !sealed.read)
    return json({ error: sealed.error, message: sealed.message, limits: DISPUTE_LIMITS }, 422);
  const read = sealed.ok ? sealed : sealed.read!;
  return json({
    page: target.url,
    seen: read.facts.seen,
    agent: read.facts.agent,
    disputes: read.facts.disputes,
    robots: read.robots,
    ...(sealed.ok
      ? {
          snapshot: {
            id: sealed.id,
            url: sealed.url,
            sha256: sealed.sha256,
            stamped_at: sealed.stamped_at,
            html: sealed.url,
            json: `${APP_ORIGIN}/api/evidence/${sealed.id}`,
          },
        }
      : { snapshot: null, seal_error: sealed.message }),
    limits: DISPUTE_LIMITS,
  });
}
