// What happened when our test shopper went to a shop, and the answer an AI assistant gets when it
// asks. The shopper lives in legibility-worker (docs/SHOPPER.md there). It gives its real name,
// follows the shop's robots.txt and never disguises itself, so each visit is one named shopper's
// experience and nothing more.
//
// The words are for somebody who runs a shop's online sales and is not technical. Say "our test
// shopper", "website settings" and "automated visitors". Do not say agent, machine, crawler or
// structured data. Asked to stay out is a request: some AI assistants do not follow it, so never
// say that a shop blocks one.
import { z } from "zod";

export const STEPS = [
  "let_in",
  "product",
  "price",
  "buy",
  "basket_rules",
  "basket",
  "checkout",
] as const;
export type Step = (typeof STEPS)[number];

export const STEP_WORDS: Readonly<Record<Step, string>> = {
  let_in: "Open the product page",
  product: "Read the product name",
  price: "Read the price",
  buy: "Find the buy button",
  basket_rules: "Be allowed to open the basket",
  basket: "Put the product in the basket",
  checkout: "Reach the checkout without an account",
};

/** The few words for a step inside a sentence, as in "we were not sure about the price". */
export const STEP_SHORT: Readonly<Record<Step, string>> = {
  let_in: "the product page",
  product: "the product name",
  price: "the price",
  buy: "the buy button",
  basket_rules: "the basket",
  basket: "adding to the basket",
  checkout: "the checkout",
};

/** Shop software the shopper can recognise. "unknown" never means "not on Shopify". */
export const PLATFORMS = [
  "shopify",
  "magento",
  "salesforce",
  "bigcommerce",
  "woocommerce",
  "unknown",
] as const;

const door = z.strictObject({
  step: z.enum(STEPS),
  state: z.enum(["open", "shut", "unclear", "not_tried"]),
  why: z.string().min(1).max(400),
});

const host = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** A shop's name here: its web address without "www.", in small letters. Null when it is not one. */
export function shopOf(typed: unknown): string | null {
  if (typeof typed !== "string" || typed.length > 4096) return null;
  const text = typed.trim().toLowerCase();
  let name: string;
  try {
    name = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return null;
  }
  name = name.replace(/^www\./, "");
  return host.test(name) ? name : null;
}

/** One visit as the shopper sends it. A visit that contradicts itself is refused. */
export const visitRow = z
  .object({
    url: z.url({ protocol: /^https?$/ }).max(4096),
    shop: z.string().refine((s) => shopOf(s) === s),
    at: z.iso.datetime(),
    agent: z.string().min(3).max(120),
    doors: z.array(door).length(STEPS.length),
    stopped: z.enum(STEPS).nullable(),
    facts: z.object({
      agentDoor: z.boolean(),
      cookieBox: z.boolean(),
      /** The product the shopper went for, as the page named it. */
      name: z.string().max(300).optional(),
      /** The shop software the page runs on. "unknown" means the shopper could not tell. */
      platform: z.enum(PLATFORMS).optional(),
    }),
    /** What the shop's rules say to each named AI agent about the basket: false where they keep it out. */
    named: z
      .array(z.object({ name: z.string().min(1).max(60), basket: z.boolean().nullable() }))
      .max(40)
      .optional(),
  })
  .refine((v) => shopOf(v.url) === v.shop, "The page is not on the shop's own site.")
  .refine((v) => v.doors.every((d, i) => d.step === STEPS[i]), "The steps are out of order.")
  .refine((v) => {
    // Nothing is tried after a shut step, or after a door that did not open.
    const shut = v.doors.findIndex((d) => d.state === "shut");
    const halt = v.doors[0]!.state !== "open" ? 0 : shut;
    const after = halt < 0 ? [] : v.doors.slice(halt + 1);
    return (
      (shut < 0 ? null : STEPS[shut]!) === v.stopped && after.every((d) => d.state === "not_tried")
    );
  }, "The shopper cannot go on after the step that stopped it.");
export type VisitRow = z.infer<typeof visitRow>;

export const VISIT_LIMITS =
  "One test of one product page, by our own test shopper. It gave its real name and followed the shop's robots.txt file. Another AI assistant may be treated differently, or may not follow that file, and the shop may have changed since. Unclear means we could not tell. It does not mean something is wrong.";

export interface BuyAnswer {
  shop: string;
  visited: boolean;
  /** "yes" is only ever said after a visit that reached the checkout. */
  can_buy: "yes" | "no" | "not_known";
  answer: string;
  visited_at?: string;
  days_old?: number;
  shopper?: string;
  page?: string;
  stopped_at?: string | null;
  steps?: Array<{ step: string; state: VisitRow["doors"][number]["state"]; why: string }>;
  /** The shop publishes a door made for agents, a shopping profile at /.well-known/ucp. */
  agent_door?: boolean;
  cookie_box?: boolean;
  /** The product the shopper went for. */
  product?: string;
  /** The named AI agents the shop's rules keep out of the basket. */
  kept_out?: string[];
  /** The shop software the page runs on, or "unknown" when the shopper could not tell. */
  platform?: (typeof PLATFORMS)[number];
  limits: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "26 December 2026" for a day written as 2026-12-26. */
export function dayWords(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month! - 1]} ${year}`;
}

/** "a", "a and b" or "a, b and c". */
export const listWords = (parts: string[], word = "and") =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} ${word} ${parts.at(-1)}`;

/** The answer for a shop that asked to be left out. It is not "not tested", which would be untrue. */
export const hiddenAnswer = (shop: string): BuyAnswer => ({
  shop,
  visited: false,
  can_buy: "not_known",
  answer: `We do not give answers about ${shop}. That says nothing about the shop, good or bad.`,
  limits: VISIT_LIMITS,
});

/** The answer for one shop. A shop we have not visited gets no praise and no blame. */
export function buyAnswer(shop: string, visit: VisitRow | null, now = Date.now()): BuyAnswer {
  if (!visit)
    return {
      shop,
      visited: false,
      can_buy: "not_known",
      answer: `We have not tested ${shop}. That says nothing about the shop, good or bad.`,
      limits: VISIT_LIMITS,
    };
  const day = dayWords(visit.at.slice(0, 10));
  const old = Math.max(0, Math.floor((now - Date.parse(visit.at)) / 86_400_000));
  const named = (state: string) =>
    visit.doors.filter((d) => d.state === state).map((d) => STEP_SHORT[d.step]);
  const tried = visit.doors.filter((d) => d.state !== "not_tried");
  const shut = visit.doors.find((d) => d.state === "shut");
  const unclear = named("unclear");
  const untried = named("not_tried");
  let answer: string;
  let can: BuyAnswer["can_buy"];
  if (shut) {
    can = "no";
    answer = `On ${day} our test shopper had to stop at ${shop}. ${shut.why}`;
  } else if (visit.doors[0]!.state !== "open") {
    can = "not_known";
    answer = `On ${day} our test shopper could not get far enough to test ${shop}. ${visit.doors[0]!.why}`;
  } else if (!unclear.length && !untried.length) {
    can = "yes";
    answer = `On ${day} our test shopper reached the checkout at ${shop}. It did not pay.`;
  } else {
    can = "not_known";
    const open = tried.length - unclear.length;
    answer =
      `On ${day} nothing stopped our test shopper at ${shop}. It passed ${open} of the ${tried.length} checks we made.` +
      (unclear.length ? ` We were not sure about ${listWords(unclear, "or")}.` : "") +
      (untried.length ? ` We did not test ${listWords(untried, "or")}.` : "");
  }
  if (old > 7) answer += ` This test is ${old} days old.`;
  return {
    shop,
    visited: true,
    can_buy: can,
    answer,
    visited_at: visit.at,
    days_old: old,
    shopper: visit.agent,
    page: visit.url,
    stopped_at: shut ? STEP_WORDS[shut.step] : null,
    steps: visit.doors.map((d) => ({ step: STEP_WORDS[d.step], state: d.state, why: d.why })),
    agent_door: visit.facts.agentDoor,
    cookie_box: visit.facts.cookieBox,
    ...(visit.facts.name ? { product: visit.facts.name } : {}),
    ...(visit.facts.platform ? { platform: visit.facts.platform } : {}),
    ...(visit.named
      ? { kept_out: visit.named.filter((n) => n.basket === false).map((n) => n.name) }
      : {}),
    limits: VISIT_LIMITS,
  };
}

/** What a reader of the whole record must know before the results, in the order they matter. */
export function recordLimits(answers: BuyAnswer[]): string[] {
  const pressed = answers.some((a) =>
    a.steps?.some((s) => s.step === STEP_WORDS.basket && s.state !== "not_tried"),
  );
  return [
    "We tested one product at each shop, one time, on the date shown. The shop may have changed since.",
    "Our test shopper is our own computer program. ChatGPT or another assistant may get a different result.",
    "Our test shopper always follows a shop's settings. Some AI assistants do not, so a No does not mean that every assistant stays out.",
    pressed
      ? "Where the shop's settings allowed it, our test shopper answered the cookie message and pressed the button that adds the product to the basket. It went no further than the first page of the checkout. It never fills in a form or pays."
      : "Our test shopper did not press anything. It did not answer cookie messages, choose a size, add the product to the basket or go to the checkout.",
    "We picked shops that allow automated visitors to read their product pages. Other shops may be stricter.",
    "Some shops also send their product details straight to AI companies. This test does not cover that.",
  ];
}
