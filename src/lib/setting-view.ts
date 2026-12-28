// What the front page says about a shop's basket setting, in a shop owner's words. The rules that
// read the setting are in src/lib/api/basket-setting.ts. Nothing here is drawn.
//
// The setting is a request, and an assistant decides for itself whether to follow it. So these
// sentences say that a shop asks. They never say that it blocks (docs/QUALITY_MANUAL.md, the
// instant basket check).
import {
  ASSISTANTS,
  pageKind,
  settingShape,
  type AskedAbout,
  type BasketSetting,
} from "@/lib/api/basket-setting";
import { dayWords, listWords } from "@/lib/api/shop-visit";

const PLACES = { basket: "basket", checkout: "checkout", both: "basket or checkout" } as const;

/** A page of the shop, as the reader would see it in their browser. */
const pageWords = (s: BasketSetting, page: string) => `${s.shop}${page}`;

/** The place a shop asks assistants to stay out of, with "its", "our" or "the" in front as needed. */
const placeWords = (s: BasketSetting, whose: "its" | "our" | "the") =>
  s.covers === "shop"
    ? "the whole shop"
    : s.page
      ? pageWords(s, s.page)
      : `${whose} ${PLACES[s.covers as keyof typeof PLACES]}`;

type Assistant = BasketSetting["assistants"][number];
const names = (s: BasketSetting, which: (a: Assistant) => unknown) =>
  s.assistants.filter(which).map((a) => a.name);

/** Everybody by one name, or the assistants that are asked by theirs. */
const whoIsAsked = (s: BasketSetting) =>
  s.answer === "asks_some" ? listWords(names(s, (a) => a.asked)) : "AI assistants";

/** What else the settings ask, and of whom, beside an answer about one page. */
const alsoWords = (s: BasketSetting, whose: "its" | "our") =>
  (["both", "basket", "checkout", "shop"] as const).flatMap((place) => {
    const who = names(s, (a) => a.also === place);
    if (!who.length) return [];
    const where = place === "shop" ? "the whole shop" : `${whose} ${PLACES[place]}`;
    return who.length === s.assistants.length
      ? `There is a similar request about ${where}.`
      : `The settings also ask ${listWords(who)} to stay out of ${where}.`;
  });

/** Who is asked to stay out of the page typed when its address ends the other way. */
const twinAsked = (s: BasketSetting, twin: NonNullable<BasketSetting["twin"]>) =>
  twin.assistants.length === s.assistants.length ? "AI assistants" : listWords(twin.assistants);

/** The page the reader typed, as the result has it. */
const typedPage = (s: BasketSetting) => (s.page ?? s.open_page)!;

export interface SettingWords {
  headline: string;
  /** Sentences under the headline. */
  sub: string[];
}

const WHY_NOT: Readonly<Record<NonNullable<BasketSetting["why"]>, string>> = {
  no_site: "We could not find a public website at this address. Please check the spelling.",
  refused:
    "The shop\u2019s website turned our program away. Some shops turn away every program they do not know, so this does not mean something is wrong.",
  no_answer:
    "The shop\u2019s website did not give us its settings. It may be busy, so please try again in a few minutes.",
  not_settings:
    "The shop\u2019s website did not send us a settings file that we could read. This does not mean something is wrong.",
  some_parts:
    "The settings ask AI assistants to stay out of most of the shop and let them into some parts of it. We could not tell whether the basket is in one of those parts.",
};

/** The result as a headline and the sentences under it. */
export function settingWords(s: BasketSetting): SettingWords {
  if (s.answer === "left_out")
    return {
      headline: "We do not give results about this shop.",
      sub: ["The shop asked us not to."],
    };
  if (s.answer === "not_known")
    return {
      headline:
        s.why === "some_parts"
          ? "We could not tell whether this shop\u2019s website settings ask AI assistants to stay out of its basket."
          : "We could not read this shop\u2019s website settings.",
      sub: [WHY_NOT[s.why ?? "no_answer"]],
    };
  const typed = s.open_page
    ? [
        `The settings do not ask AI assistants to stay out of ${pageWords(s, s.open_page)}, the page you typed.`,
        ...(s.twin
          ? [
              `They do ask ${twinAsked(s, s.twin)} to stay out of ${pageWords(s, s.twin.page)}, the same address ${s.twin.page.endsWith("/") ? "with" : "without"} a slash at the end.`,
            ]
          : []),
      ]
    : [];
  if (s.answer === "does_not_ask" && s.twin)
    return {
      headline: "The answer depends on whether the page\u2019s address ends with a slash (/).",
      sub: [
        `This shop\u2019s website settings ask ${twinAsked(s, s.twin)} to stay out of ${pageWords(s, s.twin.page)}. They do not ask this for ${pageWords(s, typedPage(s))}, the page you typed.`,
      ],
    };
  if (s.answer === "does_not_ask")
    return {
      headline: s.page
        ? `This shop\u2019s website settings do not ask AI assistants to stay out of ${pageWords(s, s.page)}.`
        : "We found nothing in this shop\u2019s website settings that asks AI assistants to stay out of its basket or checkout.",
      sub: [
        ...(s.file
          ? typed
          : ["The shop has no settings file, so it does not ask anybody to stay out."]),
        "We checked this one setting, so this does not prove that an assistant could finish an order.",
      ],
    };
  const others = names(s, (a) => a.asked === false && !a.also);
  const unknown = names(s, (a) => a.asked === null);
  const out =
    s.covers === "shop" ? "any page of the shop" : s.page ? "that page" : placeWords(s, "the");
  return {
    headline: `This shop\u2019s website settings ask ${whoIsAsked(s)} to stay out of ${placeWords(s, "its")}.`,
    sub: [
      ...alsoWords(s, "its"),
      `This is a request, and ${s.answer === "asks_some" ? whoIsAsked(s) : "some assistants"} may ignore it. An assistant that follows it will not open ${out}${s.covers === "page" ? "" : ", so a customer who uses one may not be able to finish buying"}.`,
      ...(others.length ? [`We found no such request for ${listWords(others, "or")}.`] : []),
      ...(unknown.length ? [`We could not tell what they ask of ${listWords(unknown)}.`] : []),
      ...typed,
    ],
  };
}

/** What a shop owner can do about the result. Null when there is no result to act on. */
export function nextWords(s: BasketSetting): string | null {
  if (s.answer === "not_known" || s.answer === "left_out") return null;
  if (!s.covers && s.twin)
    return `Open this page in your browser and look at the address at the top of the screen. If it is ${pageWords(s, s.twin.page)}, an assistant that follows the settings will not open it, so ask your web team to change this setting. If it is ${pageWords(s, typedPage(s))}, you do not need to change this setting for this page.`;
  if (!s.covers) {
    const change = s.page
      ? "You do not need to change this setting for this page."
      : s.file
        ? "We found nothing to change in this setting. To be sure, also check the exact address of your basket, as explained below."
        : "You do not need to change this setting.";
    return `${change} Other things can still stop an assistant, such as a cookie message or a buy button that it cannot find.`;
  }
  const what =
    s.covers === "shop"
      ? "use your shop"
      : s.covers === "page"
        ? "open this page"
        : `use your ${s.covers === "checkout" ? "checkout" : "basket"}`;
  return `If you want ${whoIsAsked(s)} to ${what}, ask your web team to change this setting. If you chose it on purpose, you do not need to do anything.`;
}

/** The name of the box on the page, so the sentences that send the reader back to it can use it. */
export const BOX = "Check your shop\u2019s basket";

/** Told only while it is true: we went by the names of the pages, because nobody gave us the address. */
export function otherAddressNote(s: BasketSetting): string | null {
  const how = `Open your basket in your browser, copy the address at the top of the screen, and paste it into the box called \u201c${BOX}\u201d.`;
  if (s.why === "some_parts") return `We can check your exact basket page. ${how}`;
  const settled = s.page || (s.open_page && pageKind(s.open_page)) || s.covers === "shop";
  if (settled || !s.file || s.answer === "not_known" || s.answer === "left_out") return null;
  return `We looked for pages with a name such as basket, bag, cart or checkout. ${s.open_page ? "If the page you typed is not your basket, we" : "We"} can also check your exact basket page. ${how}`;
}

/** What we did and did not do, with the day. */
export const doneWords = (s: BasketSetting, pasted: boolean) => {
  const day = dayWords(s.checked_at.slice(0, 10));
  return pasted
    ? `You pasted these settings on ${day}. This page read them in your browser and did not send them to us.`
    : `We checked on ${day}. ${s.file ? "We read" : "We looked for"} the settings file and did not open any other page of the shop. We did not keep this result.`;
};

/** Words a shop owner can send to whoever runs the website. Null when there is nothing to ask. */
export function messageFor(s: BasketSetting): string | null {
  if (!s.covers || !s.read_at) return null;
  const visitors = ASSISTANTS.filter((a) =>
    s.assistants.some(
      (one) =>
        one.name === a.name && (one.asked || one.also || s.twin?.assistants.includes(one.name)),
    ),
  ).map((a) => a.visitor);
  return [
    `Hello. Our website settings ask ${s.answer === "asks_some" ? whoIsAsked(s) : "AI assistants such as ChatGPT"} to stay out of ${placeWords(s, "our")}. ${[...alsoWords(s, "our"), ...(s.twin ? [`They ask ${twinAsked(s, s.twin)} to stay out of ${pageWords(s, s.twin.page)} too.`] : [])].map((one) => `${one} `).join("")}I checked on ${dayWords(s.checked_at.slice(0, 10))}.`,
    `The settings are at ${s.read_at} and ${s.more_lines ? "these are some of the lines" : s.lines.length === 1 ? "this is the line" : "these are the lines"}:\n${s.lines.join("\n")}`,
    "Did we choose this for AI assistants? Or is it there for an older reason, such as keeping these pages out of Google\u2019s search results?",
    `If we decide to let assistants in, ${visitors.length === 1 ? "the name to allow is" : "the names to allow are"} ${listWords(visitors)}. If you write a new section for ${visitors.length === 1 ? "it" : "them"}, please copy our other rules into it, because a visitor with a section of its own ignores the general one.`,
  ].join("\n\n");
}

export type Checked = { ok: true; setting: BasketSetting } | { ok: false; message: string };

const TRY_AGAIN = "We could not run the check just now. Please try again in a few minutes.";

/** Asks our server to read one shop's settings. Only the shop's address is sent, and its basket's. */
export async function checkSetting(asked: AskedAbout, signal: AbortSignal): Promise<Checked> {
  try {
    const res = await fetch("/api/basket", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shop: asked.host + (asked.page ?? "") }),
      signal,
    });
    if (res.status === 429)
      return {
        ok: false,
        message:
          "There have been too many checks from your internet connection in the last minute. Please wait a minute and try again.",
      };
    const setting = res.ok ? settingShape.safeParse(await res.json()) : null;
    return setting?.success && setting.data.shop === asked.shop
      ? { ok: true, setting: setting.data }
      : { ok: false, message: TRY_AGAIN };
  } catch {
    return { ok: false, message: TRY_AGAIN };
  }
}
