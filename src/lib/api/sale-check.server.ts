// The free sale answer, for the REST route, the MCP tool and the look-up page. No key and no
// charge. Each answer is counted, with a keyed digest of the address and never the address.
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ipHash } from "./founding-ip.server";
import { firstProductToken } from "./attribution";
import { pageKey } from "./page-key";
import { isPublicPage, publicReference } from "./public-reference";
import { clientIp, createLimiter, limitPublicRequest } from "./rate-limit";
import { keptDay, keptRows, saleAnswer, type SaleAnswer } from "./sale-answer";
import { isOn } from "./switches";
import { confirmedLookup } from "./unavailable";

const saleQuestion = z.strictObject({
  url: z.string().refine(isPublicPage).transform(publicReference),
  was: z.coerce.number().positive().max(10_000_000).optional(),
});
export const SALE_QUESTION_HELP =
  "Send one public product page address as url. You can add was, the earlier price the page shows, as a number.";

export async function keptPage(page: string) {
  return confirmedLookup(
    "kept page",
    () => supabaseAdmin.rpc("kept_page", { _page: page }),
    keptRows,
  );
}

type Route = "rest" | "mcp" | "page";

/** The answer, or what to send instead. */
export async function answerSale(
  raw: unknown,
  route: Route,
  request: Request,
): Promise<{ status: 200; body: SaleAnswer } | { status: 422; body: object }> {
  const question = saleQuestion.safeParse(raw);
  if (!question.success)
    return { status: 422, body: { error: "invalid_request", message: SALE_QUESTION_HELP } };
  return { status: 200, body: await checkSale(question.data, route, request) };
}

const perMinute = createLimiter(60, 60_000);

/** GET /api/v1/check_sale?url=...&was=... */
export async function handleCheckSale(request: Request): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  if (!isOn("saleAnswer"))
    return Response.json(
      { error: "not_open", message: "The sale answer is not open yet." },
      { status: 404, headers },
    );
  const wait = limitPublicRequest(perMinute, request);
  if (wait) return wait;
  const { body, status } = await answerSale(
    Object.fromEntries(new URL(request.url).searchParams),
    "rest",
    request,
  );
  return Response.json(body, { status, headers });
}

async function checkSale(
  question: z.infer<typeof saleQuestion>,
  route: Route,
  request: Request,
): Promise<SaleAnswer> {
  const page = pageKey(question.url);
  const kept = (await keptPage(page)).map(keptDay);
  const key = process.env.EXPORT_ID_KEY;
  // Counting must not cost anybody their answer.
  const noted = await supabaseAdmin
    .rpc("note_sale_check", {
      _page: page,
      _url: question.url,
      _days: kept.length,
      _route: route,
      _client: firstProductToken(request.headers.get("user-agent")),
      _caller: key ? ipHash(clientIp(request), key) : null,
    })
    .then(
      ({ error }) => !error,
      () => false,
    );
  if (!noted) console.error("[sale] an answer was not counted");
  return saleAnswer(question.url, kept, question.was ?? null);
}
