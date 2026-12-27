// The way in to the two deal checks, the same for a web request and an agent's tool call.
import { APP_ORIGIN } from "@/config/product";
import { validateApiKey } from "@/integrations/supabase/api-keys.server";
import { AgentUnanswered } from "./ask-agent.server";
import { firstProductToken } from "./attribution";
import { boundedText } from "./bounded-json";
import { DealProblem } from "./deal-adcp";
import { checkDeal, checkTerms } from "./deal-check.server";
import { dealQuestion, termsQuestion, whatIsWrong } from "./deal-questions";
import { createLimiter, limitPublicRequest } from "./rate-limit";
import { canSign } from "./signing.server";
import { isOn } from "./switches";

export type DealTool = "check_terms" | "check_deal";
/** An order of a hundred packages with its reports, and room to spare. */
export const LARGEST_DEAL = 1_000_000;

/** Both checks are open only when their switch is on and the answers can be signed. */
export const dealsOpen = () => isOn("deals") && canSign();

type Reply = { status: 200 | 401 | 422 | 502; body: object };
const refusal = (status: 401 | 422 | 502, error: string, message: string): Reply => ({
  status,
  body: { error, message },
});

/**
 * Asking another company's agent needs an account, so that nobody can use us to pester a
 * stranger. Comparing messages the caller already holds needs none.
 */
async function mayAsk(request: Request): Promise<boolean> {
  const auth = request.headers.get("authorization");
  const key = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null;
  const client = firstProductToken(request.headers.get("user-agent"));
  return !!(await validateApiKey(key, { client }));
}
const NEEDS_KEY = `We only ask a seller's agent for an account we know. Send a Legibility key as "Authorization: Bearer lgk_...", free at ${APP_ORIGIN}/dashboard/keys, or send the seller's messages yourself.`;

export async function answerDeal(
  tool: DealTool,
  raw: unknown,
  request: Request,
  now = new Date(),
): Promise<Reply> {
  try {
    if (tool === "check_terms") {
      const question = termsQuestion.safeParse(raw);
      if (!question.success) return refusal(422, "invalid_request", whatIsWrong(question.error));
      const { adcp } = question.data;
      if (adcp && "seller" in adcp && !(await mayAsk(request)))
        return refusal(401, "unauthorized", NEEDS_KEY);
      return { status: 200, body: await checkTerms(question.data, now) };
    }
    const question = dealQuestion.safeParse(raw);
    if (!question.success) return refusal(422, "invalid_request", whatIsWrong(question.error));
    const { reports } = question.data;
    if ("adcp" in reports && "seller" in reports.adcp && !(await mayAsk(request)))
      return refusal(401, "unauthorized", NEEDS_KEY);
    return { status: 200, body: await checkDeal(question.data, now) };
  } catch (error) {
    if (error instanceof DealProblem) return refusal(422, "cannot_compare", error.message);
    if (error instanceof AgentUnanswered) return refusal(502, "seller_unanswered", error.message);
    throw error;
  }
}

const perMinute = createLimiter(30, 60_000);

/** POST /api/v1/check_terms and /api/v1/check_deal */
export async function handleDeal(request: Request, tool: DealTool): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  const say = (status: number, error: string, message: string) =>
    Response.json({ error, message }, { status, headers });
  if (!dealsOpen()) return say(404, "not_open", "Checking deals is not open yet.");
  const wait = limitPublicRequest(perMinute, request);
  if (wait) return wait;
  let raw: unknown;
  try {
    raw = JSON.parse(await boundedText(request, LARGEST_DEAL));
  } catch {
    return say(400, "invalid_json", "Send one JSON object of up to one megabyte.");
  }
  const { status, body } = await answerDeal(tool, raw, request);
  return Response.json(body, { status, headers });
}
