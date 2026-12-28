// The front page's instant check: read one shop's website settings (its robots.txt file) and say
// whether they ask AI assistants to stay out of the basket.
//
// The address comes from a stranger, so the file is fetched under the same rules as every other
// address typed into this site (public-fetch.ts), under our real name, with a time limit. Nothing
// else at the shop is opened, and nothing about the check is kept.
import { BOT_UA } from "@/config/product";
import {
  readable,
  settingAsked,
  settingFrom,
  settingLeftOut,
  settingNotRead,
  type BasketSetting,
} from "./basket-setting";
import { requestJson } from "./bounded-json";
import { readSettings, RobotsUnavailableError } from "./permitted-page";
import { createLimiter, HOMEPAGE_CHECKS_PER_MINUTE, limitPublicRequest } from "./rate-limit";
import { shopOf } from "./shop-visit";
import { leftOut } from "./shop-visit.server";
import { isOn } from "./switches";
import { LookupUnavailable } from "./unavailable";

/** One address may be tried twice, with and without "www.", so the longest wait is two of these. */
const TIMEOUT_MS = 4_000;

type Read =
  | { rules: string; file: boolean; read_at: string }
  | { why: NonNullable<BasketSetting["why"]> };

/** The shop, or the address it sent us on to, asked to be left out of our results. */
class LeftOutError extends Error {}
/** The shop sent us on to a page that is not a settings file. We open no other page of a shop. */
class OtherPageError extends Error {}

async function read(host: string): Promise<Read> {
  let steps = 0;
  try {
    const found = await readSettings(
      `https://${host}`,
      { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": BOT_UA } },
      async (next) => {
        const shop = shopOf(next.hostname);
        // A shop's settings are at one address. We follow a move to another shop's, and no further.
        if (steps++ && next.pathname.toLowerCase() !== "/robots.txt") throw new OtherPageError();
        if (!shop) throw new OtherPageError();
        if (await leftOut(shop)) throw new LeftOutError();
      },
    );
    if (!readable(found.rules)) return { why: "not_settings" };
    return { rules: found.rules, file: found.file, read_at: found.url };
  } catch (error) {
    // Any other error means that an address was not a public website: the one typed, or a later one.
    if (!(error instanceof RobotsUnavailableError)) return { why: steps ? "no_answer" : "no_site" };
    const { status, cause } = error;
    if (cause instanceof LeftOutError || cause instanceof LookupUnavailable) throw cause;
    if ((cause as { code?: string } | undefined)?.code === "ENOTFOUND" && !steps)
      return { why: "no_site" };
    if (status === 200 || cause instanceof OtherPageError) return { why: "not_settings" };
    // 402 asks for payment first. We never pay, so that is a refusal too.
    return { why: [401, 402, 403, 429].includes(status ?? 0) ? "refused" : "no_answer" };
  }
}

/**
 * The settings of the shop at this address. Many shops answer only with "www." in front, and some
 * keep the file only there, so that address is tried too when the one typed gave us no settings.
 * A shop that turned us away has given its answer, so it is not asked again at the other address.
 */
async function readShop(host: string): Promise<Read> {
  const first = await read(host);
  if (("file" in first && first.file) || host.startsWith("www.")) return first;
  if ("why" in first && first.why === "refused") return first;
  const second = await read(`www.${host}`);
  if (!("why" in second)) return second;
  // No answer from "www." leaves it open whether the settings are there, so a shop that has no file
  // at the address typed is not told that it has none.
  return second.why === "no_site" || (second.why === "no_answer" && "why" in first)
    ? first
    : second;
}

const said = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

const perMinute = createLimiter(HOMEPAGE_CHECKS_PER_MINUTE, 60_000);

/** POST { shop: "yourshop.co.uk" }, or the address of the shop's basket. */
export async function handleBasketSetting(request: Request): Promise<Response> {
  if (!isOn("basketCheck"))
    return said({ error: "not_open", message: "This check is not open yet." }, 404);
  const wait = limitPublicRequest(perMinute, request, "checks");
  if (wait) return wait;
  let typed: unknown;
  try {
    typed = ((await requestJson(request)) as { shop?: unknown } | null)?.shop;
  } catch {
    return said({ error: "bad_request", message: "Send JSON." }, 400);
  }
  const asked = settingAsked(typed);
  if (!asked)
    return said(
      {
        error: "bad_address",
        message: "Please type your shop\u2019s web address, such as yourshop.co.uk.",
      },
      422,
    );
  const about = { shop: asked.shop, page: asked.page, checked_at: new Date().toISOString() };
  try {
    const found = await readShop(asked.host);
    return said("why" in found ? settingNotRead(about, found.why) : settingFrom(about, found), 200);
  } catch (error) {
    if (error instanceof LeftOutError) return said(settingLeftOut(about), 200);
    // Without the list of shops that asked to be left out, no result is given about any shop.
    return said(
      {
        error: "temporarily_unavailable",
        message: "We could not run the check just now. Please try again in a few minutes.",
      },
      503,
    );
  }
}
