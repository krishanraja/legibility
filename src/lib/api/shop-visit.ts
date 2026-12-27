// What happened when our own AI shopper tried to buy from a shop, and the answer an agent gets when
// it asks. The shopper lives in legibility-worker (docs/SHOPPER.md there). It gives its real name,
// obeys the shop's rules for robots and never disguises itself, so each visit is one named shopper's
// experience and nothing more.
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
  let_in: "Let in",
  product: "Product named",
  price: "Price shown",
  buy: "Buy button found",
  basket_rules: "Basket open to machines",
  basket: "Item in the basket",
  checkout: "Checkout reached as a guest",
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
  "One visit to one product page, by one shopper that gave its real name, obeyed the shop's rules for robots and did not disguise itself. Another agent may be treated differently, and the shop may have changed since. Unclear means the shopper could not tell. It is not a fault.";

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

const list = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The answer for a shop that asked to be left out. It is not "not visited", which would be untrue. */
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
      answer: `We have not visited ${shop}. That says nothing about the shop, good or bad.`,
      limits: VISIT_LIMITS,
    };
  const day = visit.at.slice(0, 10);
  const old = Math.max(0, Math.floor((now - Date.parse(visit.at)) / 86_400_000));
  const named = (state: string) =>
    visit.doors.filter((d) => d.state === state).map((d) => `"${STEP_WORDS[d.step]}"`);
  const tried = visit.doors.filter((d) => d.state !== "not_tried");
  const shut = visit.doors.find((d) => d.state === "shut");
  const unclear = named("unclear");
  const untried = named("not_tried");
  let answer: string;
  let can: BuyAnswer["can_buy"];
  if (shut) {
    can = "no";
    answer = `On ${day} our shopper stopped at "${STEP_WORDS[shut.step]}" at ${shop}. ${shut.why}`;
  } else if (visit.doors[0]!.state !== "open") {
    can = "not_known";
    answer = `On ${day} our shopper could not tell whether ${shop} would let it in. ${visit.doors[0]!.why}`;
  } else if (!unclear.length && !untried.length) {
    can = "yes";
    answer = `On ${day} our shopper got through every step at ${shop}, up to the checkout. It did not pay.`;
  } else {
    can = "not_known";
    const open = tried.length - unclear.length;
    answer =
      `On ${day} no step at ${shop} was shut to our shopper: ${open} of the ${tried.length} steps it tried were open` +
      (unclear.length ? `, and it could not tell at ${list(unclear)}.` : ".") +
      (untried.length ? ` It did not try ${list(untried)}.` : "");
  }
  if (old > 7) answer += ` This visit is ${old} days old.`;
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
    "One visit to one product page at each shop, on the day shown beside it.",
    "The shopper gave its real name and obeyed each shop's rules for robots. It never types, signs in or pays.",
    pressed
      ? "Where the shop's rules allowed it, the shopper answered a cookie box and pressed the button that puts the product in the basket. It goes no further than the first page of the checkout."
      : "The shopper pressed nothing: it did not answer cookie boxes, choose a size or press a buy button. The last two steps, the basket and the checkout, were not tried.",
    "These shops were chosen because they let a named reader in, so they are friendlier to machines than shops in general.",
    "Shut is said only where the shop's own rules say no or the shop refused. Where the shopper could not find a thing, or something stood in the way, it says unclear. Unclear is not a fault.",
  ];
}
