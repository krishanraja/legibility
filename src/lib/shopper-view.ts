// What the front page says about the visits of our test shopper, worked out from the answers the
// server sends. Nothing here is drawn, fetched or remembered: every function takes the answers and
// gives back counts, groups and sentences, so a figure on the page can only be one that was counted.
//
// The reader runs a shop's online sales and is not technical. Every sentence has to make sense to
// somebody who has never seen the page (docs/QUALITY_MANUAL.md, the front page).
import {
  STEPS,
  STEP_SHORT,
  STEP_WORDS,
  dayWords,
  listWords,
  shopOf,
  type BuyAnswer,
} from "@/lib/api/shop-visit";

export type StepState = "open" | "shut" | "unclear" | "not_tried";

export interface VisitStep {
  /** The step's place in the visit, counted from 1. */
  n: number;
  step: string;
  state: StepState;
  why: string;
}

/** One visit in the shape the page draws. */
export interface Visit {
  shop: string;
  product: string | null;
  page: string | null;
  /** When the shopper went, as the server gave it. */
  visitedAt: string | null;
  shopper: string | null;
  cookieBox: boolean | null;
  keptOut: string[];
  steps: VisitStep[];
  /** The answer an AI assistant gets for this shop, in the server's own words. */
  answer: string;
}

/** Stopped: a step was shut. Unclear: none shut, at least one unclear. Open: every step tried was open. */
export type Outcome = "stopped" | "unclear" | "open";

/** Each step is asked as a question, so its state is the answer to it. */
export const STATE_WORDS: Readonly<Record<StepState, string>> = {
  open: "Yes",
  unclear: "Not sure",
  shut: "No",
  not_tried: "Not tested",
};

const QUESTIONS: Readonly<Record<string, string>> = {
  [STEP_WORDS.let_in]: "Can it open the product page?",
  [STEP_WORDS.product]: "Can it read the product name?",
  [STEP_WORDS.price]: "Can it read the price?",
  [STEP_WORDS.buy]: "Can it find the buy button?",
  [STEP_WORDS.basket_rules]: "Is it allowed to open the basket?",
  [STEP_WORDS.basket]: "Can it put the product in the basket?",
  [STEP_WORDS.checkout]: "Can it reach the checkout without an account?",
};

const SHORT: Readonly<Record<string, string>> = Object.fromEntries(
  STEPS.map((step) => [STEP_WORDS[step], STEP_SHORT[step]]),
);

/** The names that open a page because a person asked, by the assistant the person was talking to. */
const ASSISTANTS: Readonly<Record<string, string>> = {
  "ChatGPT-User": "ChatGPT",
  "Claude-User": "Claude",
  "Perplexity-User": "Perplexity",
};

/** A reason longer than this does not read at a glance, so its record is not picked as an example. */
const SHORT_REASON = 125;

const NUMBER_WORDS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];

/** A small number in words, as it is written in a sentence. */
export const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const shops = (n: number) => `${n} ${plural(n, "shop", "shops")}`;
const capital = (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}`;

/** Straight quote marks made typographic. It changes no word. */
export function typo(text: string): string {
  const marks = text.split('"').length - 1;
  let seen = 0;
  // An odd number of marks cannot be paired, as in a length given in inches, so they are left alone.
  const quoted =
    marks > 0 && marks % 2 === 0
      ? text.replace(/"/g, () => (seen++ % 2 === 0 ? "\u201c" : "\u201d"))
      : text;
  return quoted.replace(/'/g, "\u2019");
}

/** The question a step answers. A step this page does not know keeps its own name. */
export const stepQuestion = (step: string) => QUESTIONS[step] ?? typo(step);

/** The few words for a step inside a sentence, as in "had to stop at the price". */
export const shortStep = (step: string) => SHORT[step] ?? `\u201c${typo(step)}\u201d`;

/** The answers that hold a visit, in the shape the page draws, by shop name. */
export function visitsOf(answers: readonly BuyAnswer[]): Visit[] {
  return answers
    .filter((a) => a.visited && Array.isArray(a.steps) && a.steps.length > 0)
    .map((a) => ({
      shop: a.shop,
      product: a.product ?? null,
      page: a.page ?? null,
      visitedAt: a.visited_at ?? null,
      shopper: a.shopper ?? null,
      cookieBox: a.cookie_box ?? null,
      keptOut: a.kept_out ?? [],
      steps: a.steps!.map((s, i) => ({
        n: i + 1,
        step: s.step,
        state: s.state,
        why: s.why,
      })),
      answer: a.answer,
    }))
    .sort((a, b) => a.shop.localeCompare(b.shop));
}

export const triedSteps = (v: Visit) => v.steps.filter((s) => s.state !== "not_tried");
export const untriedSteps = (v: Visit) => v.steps.filter((s) => s.state === "not_tried");
const unclearSteps = (v: Visit) => v.steps.filter((s) => s.state === "unclear");
/** The step that stopped the shopper, if one did. */
export const shutStep = (v: Visit) => v.steps.find((s) => s.state === "shut") ?? null;

export function outcomeOf(v: Visit): Outcome {
  if (shutStep(v)) return "stopped";
  const tried = triedSteps(v);
  return tried.length > 0 && tried.every((s) => s.state === "open") ? "open" : "unclear";
}

/** Shut at this step means the shop's own settings ask automated visitors to stay out of the basket. */
const bySettings = (s: VisitStep) => s.step === STEP_WORDS.basket_rules;

/** The assistants people talk to that this shop's settings ask to stay out, by the name people use. */
export const assistantsOf = (v: Visit) =>
  Object.entries(ASSISTANTS)
    .filter(([name]) => v.keptOut.includes(name))
    .map(([, assistant]) => assistant);

/** Who is asked to stay out: "AI assistants" only where every shop in question asks one by name or by a rule for all. */
const whoIsAsked = (visits: readonly Visit[]) =>
  visits.every((v) => assistantsOf(v).length > 0) ? "AI assistants" : "automated visitors";

/** A few words for one visit, as they stand under its name. */
export function briefOf(v: Visit): string {
  const shut = shutStep(v);
  if (shut)
    return bySettings(shut)
      ? `${capital(whoIsAsked([v]))} are asked to stay out of the basket`
      : `Our test shopper had to stop at ${shortStep(shut.step)}`;
  if (outcomeOf(v) === "open") return "We found nothing in the way";
  const unclear = unclearSteps(v).map((s) => shortStep(s.step));
  return unclear.length ? `Not sure about ${listWords(unclear, "or")}` : "Nothing was tested";
}

export interface Verdict {
  outcome: Outcome;
  headline: string;
  /** Sentences under the headline. None of them is a reason from the record. */
  sub: string[];
}

/** The result of one visit as a headline and the sentences under it. */
export function verdictOf(v: Visit): Verdict {
  const shut = shutStep(v);
  const tried = triedSteps(v);
  const unclear = listWords(
    unclearSteps(v).map((s) => shortStep(s.step)),
    "or",
  );
  if (shut)
    return {
      outcome: "stopped",
      headline: bySettings(shut)
        ? `This shop\u2019s website settings ask ${whoIsAsked([v])} to stay out of the basket.`
        : `Our test shopper had to stop at ${shortStep(shut.step)}.`,
      sub: [
        ...(bySettings(shut)
          ? [
              "This is a request, so some assistants may still go in. One that follows it can show the product to a customer, but has to stop at the basket. The shop may have chosen this on purpose.",
            ]
          : []),
        ...(unclear ? [`We were also not sure about ${unclear}.`] : []),
      ],
    };
  if (outcomeOf(v) === "open")
    return {
      outcome: "open",
      headline: "We found nothing in the way at this shop.",
      sub: untriedSteps(v).length
        ? [
            `${untestedSentence(untriedSteps(v))!} So this does not prove that an assistant could finish an order.`,
          ]
        : [],
    };
  return {
    outcome: "unclear",
    headline: unclear
      ? `Nothing stopped our test shopper, but we were not sure about ${unclear}.`
      : "Nothing was tested on this visit.",
    sub: unclear ? ["This does not mean something is wrong. The reasons are below."] : [],
  };
}

export interface Group {
  key: string;
  outcome: Outcome;
  title: string;
  visits: Visit[];
}

/**
 * Every visit in one group: stopped (one group for each step that stopped the shopper, the
 * commonest first), then none shut and some unclear, then open at every step tried.
 */
export function groupsOf(visits: readonly Visit[]): Group[] {
  const stops = new Map<string, { n: number; settings: boolean; visits: Visit[] }>();
  for (const v of visits) {
    const shut = shutStep(v);
    if (!shut) continue;
    const held = stops.get(shut.step) ?? { n: shut.n, settings: bySettings(shut), visits: [] };
    held.visits.push(v);
    stops.set(shut.step, held);
  }
  const groups: Group[] = [...stops.entries()]
    .sort(([, a], [, b]) => b.visits.length - a.visits.length || a.n - b.n)
    .map(([step, held]) => ({
      key: `stopped:${step}`,
      outcome: "stopped" as const,
      title: held.settings
        ? `${capital(whoIsAsked(held.visits))} are asked to stay out of the basket`
        : `Our test shopper had to stop at ${shortStep(step)}`,
      visits: held.visits,
    }));
  const unclear = visits.filter((v) => outcomeOf(v) === "unclear");
  if (unclear.length)
    groups.push({
      key: "unclear",
      outcome: "unclear",
      title: "We could not be sure",
      visits: unclear,
    });
  const open = visits.filter((v) => outcomeOf(v) === "open");
  if (open.length)
    groups.push({
      key: "open",
      outcome: "open",
      title: "We found nothing in the way",
      visits: open,
    });
  return groups;
}

export interface Tally {
  shops: number;
  stopped: number;
  unclear: number;
  open: number;
}

export function tallyOf(visits: readonly Visit[]): Tally {
  const count = (o: Outcome) => visits.filter((v) => outcomeOf(v) === o).length;
  return {
    shops: visits.length,
    stopped: count("stopped"),
    unclear: count("unclear"),
    open: count("open"),
  };
}

/** "26 December 2026, 18:28 UTC" for the time the server gave. */
export const visitedWords = (iso: string) =>
  `${dayWords(iso.slice(0, 10))}, ${iso.slice(11, 16)} UTC`;

export interface Days {
  /** The day of the newest visit, in words, or nothing when no visit is dated. */
  newest: string | null;
  /** Every dated visit was made on that one day. */
  oneDay: boolean;
}

export function daysOf(visits: readonly Visit[]): Days {
  const days = visits
    .map((v) => v.visitedAt?.slice(0, 10))
    .filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const newest = days.at(-1);
  return newest
    ? { newest: dayWords(newest), oneDay: days[0] === newest }
    : { newest: null, oneDay: false };
}

/** A shopper's name without the version and the address it carries: "ExampleBot". */
export const agentName = (agent: string) => agent.split(/[/ (]/)[0]!;

/** The name the shopper gave on the newest visit. */
export function shopperName(visits: readonly Visit[]): string | null {
  const newest = [...visits]
    .filter((v) => v.shopper)
    .sort((a, b) => (b.visitedAt ?? "").localeCompare(a.visitedAt ?? ""))[0];
  return newest ? agentName(newest.shopper!) : null;
}

/** What nobody tested, in a sentence, or nothing when every step was tried. */
export function untestedSentence(steps: readonly { step: string }[], where = ""): string | null {
  if (!steps.length) return null;
  const words = listWords(
    steps.map((s) => shortStep(s.step)),
    "or",
  );
  return `We did not test ${words}${where}.`;
}

/**
 * The shopper's reason in two parts: the sentence a shop owner reads, and the page the shop's
 * robots.txt names, which only a web team needs. It reads the shopper's own sentence
 * (legibility-worker, src/shopper/doors.ts), so a change of words there needs one here. A sentence
 * it does not know is given back whole.
 */
export function reasonOf(why: string): { text: string; page: string | null } {
  const rule =
    /^The shop's website settings \(its robots\.txt file\) (ask automated visitors not to open|let automated visitors open) the (basket|checkout) page, (\S+)\.$/.exec(
      why,
    );
  return rule
    ? {
        text: `The shop\u2019s website settings ${rule[1]!.replace(/automated visitors( not)?/, (who, not) => `automated visitors, such as AI assistants,${not ?? ""}`)} the ${rule[2]} page.`,
        page: rule[3]!,
      }
    : { text: typo(why), page: null };
}

/** "31 online shops", "1 online shop". */
export const shopsWords = (n: number) => `${n} online ${plural(n, "shop", "shops")}`;

/** The result in sentences: how many ask assistants to stay out, how many passed, how many we were not sure about. */
export function resultSentences(visits: readonly Visit[]): string[] {
  const n = visits.length;
  if (n === 1) return [verdictOf(visits[0]!).headline];
  const tally = tallyOf(visits);
  const out = groupsOf(visits)
    .filter((g) => g.outcome === "stopped")
    .map((g, i) => {
      const step = shutStep(g.visits[0]!)!;
      const at = i ? `At ${numberWord(g.visits.length)}` : `At ${g.visits.length} of the ${n}`;
      return bySettings(step)
        ? `${at}, the shop\u2019s website settings ask ${whoIsAsked(g.visits)} to stay out of the basket.`
        : `${at}, our test shopper had to stop at ${shortStep(step.step)}.`;
    });
  if (tally.open)
    out.push(
      out.length
        ? `At ${numberWord(tally.open)}, we found nothing in the way.`
        : `At ${tally.open === n ? "all" : tally.open} of the ${n}, we found nothing in the way.`,
    );
  if (tally.unclear)
    out.push(
      out.length
        ? `At the other ${numberWord(tally.unclear)}, we could not be sure.`
        : `At all of the ${n}, we could not be sure.`,
    );
  return out;
}

/** Whether any visit went past the buy button, which the shopper only does by pressing it. */
const pressed = (visits: readonly Visit[]) =>
  visits.some((v) => v.steps.some((s) => s.step === STEP_WORDS.basket && s.state !== "not_tried"));

/** What was done, in short, for the first screen. */
export function shortLimits(visits: readonly Visit[]): string[] {
  const days = daysOf(visits);
  return [
    days.newest
      ? days.oneDay
        ? `We did this on ${days.newest}.`
        : `The latest test was on ${days.newest}.`
      : "",
    pressed(visits)
      ? "We never buy anything."
      : "We stopped before the basket and did not buy anything.",
  ].filter(Boolean);
}

/** Said beside "Can it open the product page?", because the shops were picked for a yes there. */
export const chosenNote = (limits: readonly string[]): string | null =>
  limits.some((l) => /^We picked shops that allow automated visitors/.test(l))
    ? "We only picked shops that allow this, so every shop says yes here."
    : null;

export interface ChartRow {
  n: number;
  step: string;
  counts: Record<StepState, number>;
}

export interface Chart {
  whole: Tally;
  /** The steps at least one visit tried. */
  rows: ChartRow[];
  /** The steps no visit tried. */
  untried: Array<{ n: number; step: string }>;
}

/** The count across every shop, step by step. */
export function chartOf(visits: readonly Visit[]): Chart {
  const names = visits[0]?.steps.map((s) => s.step) ?? [];
  const rows: ChartRow[] = [];
  const untried: Chart["untried"] = [];
  names.forEach((step, i) => {
    const counts: Record<StepState, number> = { open: 0, unclear: 0, shut: 0, not_tried: 0 };
    for (const v of visits) counts[v.steps[i]?.state ?? "not_tried"]++;
    if (counts.not_tried === visits.length) untried.push({ n: i + 1, step });
    else rows.push({ n: i + 1, step, counts });
  });
  return { whole: tallyOf(visits), rows, untried };
}

/** The words beside the counts of the whole visit. */
export function wholeWords(visits: readonly Visit[]): Record<Outcome, string> {
  const stops = groupsOf(visits).filter((g) => g.outcome === "stopped");
  const settings = stops.length === 1 && bySettings(shutStep(stops[0]!.visits[0]!)!);
  return {
    open: "We found nothing in the way",
    unclear: "We could not be sure",
    stopped: settings
      ? `Ask ${whoIsAsked(stops[0]!.visits)} to stay out of the basket`
      : "Stopped our test shopper",
  };
}

/**
 * Why the buy button was not always found, counted from the reasons the shopper recorded. Null when
 * it was never in doubt. The three reasons are read from the shopper's own sentences
 * (legibility-worker, src/shopper/doors.ts), so a change of words there needs one here.
 */
export function buyButtonNote(visits: readonly Visit[]): string | null {
  const reasons = visits.flatMap((v) =>
    v.steps.filter((s) => s.step === STEP_WORDS.buy && s.state === "unclear").map((s) => s.why),
  );
  if (!reasons.length) return null;
  const notToday = reasons.filter((w) => /cannot be bought today/.test(w));
  const choice = reasons.filter((w) => /(?:until you choose this|asks for this) first/.test(w));
  const cookie = reasons.filter((w) => /cookie message was in front of the page/.test(w));
  const lead = `At ${shops(reasons.length)} we were not sure about the buy button.`;
  const sorted =
    notToday.length + choice.length + cookie.length === reasons.length &&
    new Set([...notToday, ...choice, ...cookie]).size === new Set(reasons).size;
  if (!sorted) return `${lead} Each shop\u2019s result gives the reason.`;
  const at = (k: number, words: string) => (k ? [`At ${numberWord(k)}, ${words}`] : []);
  return [
    lead,
    ...at(notToday.length, "the product was not on sale that day, so we could not check."),
    ...at(choice.length, "the customer has to choose or type something first, such as a size."),
    ...at(cookie.length, "a cookie message was in the way."),
  ].join(" ");
}

/**
 * Up to three records to open the page with, one of each outcome, the commonest outcome first.
 * A stopped record is taken from the step that stopped the most shops. Within an outcome the pick
 * is the first by name whose story is plainest: for a stopped visit the fewest unclear steps,
 * then reasons short enough to read at a glance.
 */
export function examplesOf(visits: readonly Visit[]): Visit[] {
  const tally = tallyOf(visits);
  const outcomes: Outcome[] = ["stopped", "unclear", "open"];
  const commonestStop = groupsOf(visits).find((g) => g.outcome === "stopped")?.visits;
  const long = (v: Visit) =>
    Math.max(0, ...triedSteps(v).map((s) => s.why.length)) > SHORT_REASON ? 1 : 0;
  return outcomes
    .filter((o) => tally[o] > 0)
    .sort((a, b) => tally[b] - tally[a])
    .map((o) => {
      const unclear = (v: Visit) => (o === "stopped" ? unclearSteps(v).length : 0);
      const among = o === "stopped" ? commonestStop! : visits.filter((v) => outcomeOf(v) === o);
      return [...among].sort(
        (a, b) => unclear(a) - unclear(b) || long(a) - long(b) || a.shop.localeCompare(b.shop),
      )[0]!;
    });
}

export type Found =
  | { kind: "empty" }
  | { kind: "found"; visit: Visit }
  /** A shop's address, with no visit on this page. */
  | { kind: "missing"; shop: string }
  /** Text that is not a shop's address. */
  | { kind: "odd"; typed: string };

/** Looks a typed shop up in the visits on this page. It asks nobody. */
export function findShop(visits: readonly Visit[], typed: string): Found {
  const text = typed.trim();
  if (!text) return { kind: "empty" };
  const shop = shopOf(text);
  if (shop) {
    const visit =
      visits.find((v) => v.shop === shop) ?? visits.find((v) => shop.endsWith(`.${v.shop}`));
    return visit ? { kind: "found", visit } : { kind: "missing", shop };
  }
  // A bare name, such as the part of an address before the first dot, finds a shop when only one matches.
  const bare = text.toLowerCase();
  const named = /^[a-z0-9-]+$/.test(bare)
    ? visits.filter((v) => v.shop.split(".")[0] === bare)
    : [];
  return named.length === 1
    ? { kind: "found", visit: named[0]! }
    : { kind: "odd", typed: text.slice(0, 80) };
}

/** What the reader last looked up: nothing yet, a shop with a visit, or a name with none. */
export type Looked =
  | { kind: "none" }
  | { kind: "visit"; visit: Visit }
  | { kind: "unvisited"; shop: string };

/** Whether the shopper went past the buy button on this visit, which it only does by pressing it. */
const pressedOn = (v: Visit) => pressed([v]);

/** What the record says about a cookie message, or nothing when the visit does not say. */
export function cookieWords(v: Visit): string | null {
  if (v.cookieBox === null) return null;
  if (!v.cookieBox) return "There was none in front of the page.";
  return pressedOn(v)
    ? "There was one in front of the page."
    : "There was one in front of the page. We left it alone.";
}

/** The heading over the list of every shop. */
export const listHeading = (visits: readonly Visit[]) =>
  visits.length === 1 ? "The one shop we have tested" : `The ${visits.length} shops we have tested`;

/** Where every figure on the page comes from. */
export function figuresSentence(visits: readonly Visit[]): string {
  const days = daysOf(visits);
  const n = visits.length;
  const from = !days.newest
    ? ""
    : days.oneDay
      ? ` on ${days.newest}`
      : `, the latest on ${days.newest}`;
  return `All the shop results on this page come from our own tests of ${shops(n)}${from}.`;
}

/** The words over the records the page opens with. */
export const picksCaption = (examples: number) =>
  examples > 1 ? `Or see one of these ${numberWord(examples)} results.` : "Or see this result.";
