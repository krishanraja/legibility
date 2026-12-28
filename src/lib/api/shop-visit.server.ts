// The free answer on where our own AI shopper stopped at a shop, for the REST route and the MCP
// tool, and the door the shopper's job hands its visits in at. No key and no charge.
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { boundedText } from "./bounded-json";
import { createLimiter, limitPublicRequest } from "./rate-limit";
import {
  buyAnswer,
  hiddenAnswer,
  recordLimits,
  shopOf,
  visitRow,
  type BuyAnswer,
} from "./shop-visit";
import { isOn } from "./switches";
import { confirmedLookup } from "./unavailable";

export const CAN_BUY_HELP =
  "Send one shop's web address as shop, such as shop.example or a page on it.";

const held = z
  .array(
    z.union([
      z.object({ hidden: z.literal(true) }),
      z.object({ hidden: z.literal(false), visit: visitRow }),
    ]),
  )
  .max(1);
const said = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** What we hold on a shop: its latest visit, that it asked to be left out, or nothing. */
const heldOn = async (shop: string) =>
  (
    await confirmedLookup(
      "shop visit",
      () => supabaseAdmin.rpc("shop_visit", { _shop: shop }),
      held,
    )
  )[0];

/** Whether a shop asked us not to give results about it. "uk.shop.example" belongs to "shop.example". */
export async function leftOut(shop: string): Promise<boolean> {
  const parts = shop.split(".");
  const names = parts.slice(0, -1).map((_, i) => parts.slice(i).join("."));
  // The last few names are enough: the list holds shops, and a shop's name is short.
  const asked = [...new Set([shop, ...names.slice(-4)])];
  return (await Promise.all(asked.map(heldOn))).some((row) => row?.hidden);
}

/** The answer, or what to send instead. */
export async function answerCanBuy(
  raw: unknown,
  now = Date.now(),
): Promise<{ status: 200; body: BuyAnswer } | { status: 422; body: object }> {
  const asked = z.strictObject({ shop: z.unknown() }).safeParse(raw);
  const shop = asked.success ? shopOf(asked.data.shop) : null;
  if (!shop) return { status: 422, body: { error: "invalid_request", message: CAN_BUY_HELP } };
  const row = await heldOn(shop);
  if (row?.hidden) return { status: 200, body: hiddenAnswer(shop) };
  return { status: 200, body: buyAnswer(shop, row?.visit ?? null, now) };
}

export interface FrontPage {
  answers: BuyAnswer[];
  limits: string[];
  /** Whether the look-up box reads the basket setting of a shop we have not tested. */
  check: boolean;
}
/** The most shops the front page shows. The database function stops at the same number. */
const MOST_SHOPS = 600;
const latest = z.array(z.object({ visit: visitRow })).max(MOST_SHOPS);

/**
 * The record the front page is drawn from: the latest visit to every shop, or null while the page
 * is not open. No shop's name is written in this repository. They come from the database.
 */
export async function frontPage(now = Date.now()): Promise<FrontPage | null> {
  if (!isOn("visits")) return null;
  const rows = await confirmedLookup(
    "shop visits",
    () => supabaseAdmin.rpc("shop_visits_latest"),
    latest,
  );
  const answers = rows
    .map(({ visit }) => buyAnswer(visit.shop, visit, now))
    .sort((a, b) => a.shop.localeCompare(b.shop));
  return { answers, limits: recordLimits(answers), check: isOn("basketCheck") };
}

const perMinute = createLimiter(60, 60_000);

/** GET /api/v1/can_buy?shop=... */
export async function handleCanBuy(request: Request): Promise<Response> {
  if (!isOn("visits"))
    return said({ error: "not_open", message: "This answer is not open yet." }, 404);
  const wait = limitPublicRequest(perMinute, request);
  if (wait) return wait;
  const { body, status } = await answerCanBuy(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  return said(body, status);
}

/** A day of visits is a few hundred kilobytes. */
const MOST_SENT = 4_400_000;
const sent = z.strictObject({ visits: z.array(visitRow).min(1).max(5000) });

/** POST from the shopper's job: its visits, kept whole or not at all. A visit sent again replaces the one held. */
export async function keepVisits(request: Request, now = Date.now()): Promise<Response> {
  let visits: z.infer<typeof sent>["visits"];
  try {
    visits = sent.parse(JSON.parse(await boundedText(request, MOST_SENT))).visits;
  } catch {
    return said({ error: "not_visits", message: "The visits could not be read." }, 422);
  }
  // A visit dated ahead of now would stay the shop's latest answer for good.
  if (visits.some((visit) => Date.parse(visit.at) > now + 600_000))
    return said({ error: "not_visits", message: "A visit is dated in the future." }, 422);
  const { data, error } = await supabaseAdmin.rpc("keep_shop_visits", {
    _rows: visits.map((visit) => ({ shop: visit.shop, at: visit.at, visit })),
  });
  if (error || typeof data !== "number")
    return said({ error: "not_kept", message: "The visits could not be kept." }, 503);
  return said({ sent: visits.length, kept: data }, 200);
}
