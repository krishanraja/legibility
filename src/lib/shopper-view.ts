// What the front page says about the visits of our own AI shopper, worked out from the answers the
// server sends. Nothing here is drawn, fetched or remembered: every function takes the answers and
// gives back counts, groups and sentences, so a figure on the page can only be one that was counted.
import { STEP_WORDS, shopOf, type BuyAnswer } from "@/lib/api/shop-visit";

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
  /** The answer an agent gets for this shop, in the server's own words. */
  answer: string;
}

/** Stopped: a step was shut. Unclear: none shut, at least one unclear. Open: every step tried was open. */
export type Outcome = "stopped" | "unclear" | "open";

export const STATE_WORDS: Readonly<Record<StepState, string>> = {
  open: "open",
  unclear: "unclear",
  shut: "shut",
  not_tried: "not tried",
};

const SHORT: Readonly<Record<string, string>> = {
  [STEP_WORDS.let_in]: "being let in",
  [STEP_WORDS.product]: "naming the product",
  [STEP_WORDS.price]: "the price",
  [STEP_WORDS.buy]: "the buy button",
  [STEP_WORDS.basket_rules]: "the basket",
  [STEP_WORDS.basket]: "putting the item in the basket",
  [STEP_WORDS.checkout]: "the checkout",
};

const QUESTIONS: Readonly<Record<string, string>> = {
  [STEP_WORDS.let_in]: "Did the shop let a named AI shopper open the product page?",
  [STEP_WORDS.product]: "Could the shopper tell what the product was?",
  [STEP_WORDS.price]:
    "Could it read a price, and did that price match the shop\u2019s data for machines?",
  [STEP_WORDS.buy]: "Could it find a button or a link for buying?",
  [STEP_WORDS.basket_rules]: "Do the shop\u2019s rules for robots let a machine open the basket?",
  [STEP_WORDS.basket]: "Could it put the item in the basket?",
  [STEP_WORDS.checkout]: "Could it reach checkout without an account?",
};

/** A reason longer than this does not read at a glance, so its record is not picked as an example. */
const SHORT_REASON = 100;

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

/** A small number in words, as it is written in a sentence. */
export const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "a", "a and b" or "a, b and c". */
const listed = (parts: string[]) =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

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

/** The plain words for a step, as in "stopped at the basket". An unknown step keeps its own name. */
export const shortStep = (step: string) => SHORT[step] ?? `\u201c${typo(step)}\u201d`;

/** The question a step answers, or nothing for a step this page does not know. */
export const stepQuestion = (step: string) => QUESTIONS[step] ?? null;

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

/** Shut at this step means the shop's own rules for robots ask machines to keep out of the basket. */
const byRules = (s: VisitStep) => s.step === STEP_WORDS.basket_rules;

/** "step 4, the buy button" or "step 4, the buy button, and step 5, the basket". */
const nameSteps = (steps: VisitStep[]) => {
  const parts = steps.map((s) => `step ${s.n}, ${shortStep(s.step)}`);
  return parts.length < 2
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}`;
};

/** A few words for one visit, as they stand beside its name: "stopped at the basket by the shop's rules". */
export function briefOf(v: Visit): string {
  const shut = shutStep(v);
  if (shut)
    return `stopped at ${shortStep(shut.step)}${byRules(shut) ? " by the shop\u2019s rules" : ""}`;
  const tried = triedSteps(v).length;
  if (outcomeOf(v) === "open")
    return `open at ${tried === 1 ? "the 1 checked step" : `all ${tried} checked steps`}`;
  return `no step shut, ${unclearSteps(v).length} unclear`;
}

export interface Verdict {
  outcome: Outcome;
  /** The headline in three parts, so the page can mark where the shopper stopped. */
  before: string;
  where: string;
  after: string;
  /** Sentences under the headline. None of them is a reason from the record. */
  sub: string[];
}

/** The result of one visit as a headline and the sentences under it. */
export function verdictOf(v: Visit): Verdict {
  const shut = shutStep(v);
  const tried = triedSteps(v);
  const unclear = unclearSteps(v);
  const untried = untriedSteps(v);
  const notTried = untried.length
    ? `${plural(untried.length, "Step", "Steps")} ${listed(untried.map((s) => String(s.n)))} ${plural(untried.length, "was", "were")} not tried in this trial.`
    : null;
  if (shut) {
    const earlier = unclear.filter((s) => s.n < shut.n);
    return {
      outcome: "stopped",
      before: "The shopper stopped at ",
      where: `step ${shut.n} of ${v.steps.length}, ${shortStep(shut.step)}`,
      after: byRules(shut) ? ", as the shop\u2019s own rules ask." : ".",
      sub: [
        ...(byRules(shut)
          ? ["A shop is free to set that rule, and a shopper that obeys it stops here."]
          : []),
        ...(earlier.length
          ? [
              `Before that, the shopper could not tell at ${nameSteps(earlier)}. Unclear is not a fault.`,
            ]
          : []),
      ],
    };
  }
  if (outcomeOf(v) === "open")
    return {
      outcome: "open",
      before: `Every step the shopper could check was open, ${tried.length} of ${tried.length}.`,
      where: "",
      after: "",
      sub: notTried ? [notTried] : [],
    };
  const open = tried.length - unclear.length;
  const counted = !tried.length
    ? "No step was tried on this visit."
    : open
      ? `No step was shut. ${open} of the ${tried.length} checked steps ${plural(open, "was", "were")} open and ${unclear.length} ${plural(unclear.length, "was", "were")} unclear.`
      : tried.length === 1
        ? "No step was shut. The one step checked was unclear."
        : `No step was shut. All ${tried.length} checked steps were unclear.`;
  return {
    outcome: "unclear",
    before: counted,
    where: "",
    after: "",
    sub: unclear.length
      ? [`The shopper could not tell at ${nameSteps(unclear)}. Unclear is not a fault.`]
      : [],
  };
}

/** The headline of a verdict as one sentence, for a screen reader. */
export const verdictText = (v: Visit) => {
  const said = verdictOf(v);
  return `${said.before}${said.where}${said.after}`;
};

export interface Group {
  key: string;
  outcome: Outcome;
  title: string;
  /** A sentence that belongs beside this result. */
  note: string | null;
  visits: Visit[];
}

/**
 * Every visit in one group: stopped (one group for each step that stopped the shopper, the
 * commonest first), then none shut and some unclear, then open at every step tried.
 */
export function groupsOf(visits: readonly Visit[]): Group[] {
  const stops = new Map<string, { n: number; rules: boolean; visits: Visit[] }>();
  for (const v of visits) {
    const shut = shutStep(v);
    if (!shut) continue;
    const held = stops.get(shut.step) ?? { n: shut.n, rules: byRules(shut), visits: [] };
    held.visits.push(v);
    stops.set(shut.step, held);
  }
  const groups: Group[] = [...stops.entries()]
    .sort(([, a], [, b]) => b.visits.length - a.visits.length || a.n - b.n)
    .map(([step, held]) => ({
      key: `stopped:${step}`,
      outcome: "stopped" as const,
      title: `Stopped at ${shortStep(step)}${held.rules ? " by the shop\u2019s rules" : ""}`,
      note: held.rules
        ? "A shop is free to set that rule, and a shopper that obeys it stops here."
        : null,
      visits: held.visits,
    }));
  const unclear = visits.filter((v) => outcomeOf(v) === "unclear");
  if (unclear.length)
    groups.push({
      key: "unclear",
      outcome: "unclear",
      title: "No step shut, some unclear",
      note: null,
      visits: unclear,
    });
  const open = visits.filter((v) => outcomeOf(v) === "open");
  if (open.length) {
    const tried = new Set(open.map((v) => triedSteps(v).length));
    const all = [...tried][0]!;
    groups.push({
      key: "open",
      outcome: "open",
      title:
        tried.size === 1 && all > 1
          ? `Open at all ${numberWord(all)} checked steps`
          : "Open at every step tried",
      note: null,
      visits: open,
    });
  }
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

/** "26 December 2026" for a day written as 2026-12-26. */
export function dayWords(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month! - 1]} ${year}`;
}

/** "2026-12-26 18:28 UTC" for the time the server gave. */
export const visitedWords = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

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

/** A shopper's name without the address it carries: "ExampleBot/1.0". */
export const agentName = (agent: string) => agent.split(" (")[0]!.trim();

/** The name the shopper gave on the newest visit. */
export function shopperName(visits: readonly Visit[]): string | null {
  const newest = [...visits]
    .filter((v) => v.shopper)
    .sort((a, b) => (b.visitedAt ?? "").localeCompare(a.visitedAt ?? ""))[0];
  return newest ? agentName(newest.shopper!) : null;
}

/** "31 online shops", "1 online shop". */
export const shopsWords = (n: number) => `${n} online ${plural(n, "shop", "shops")}`;

/** The sentence under the headline: how many stopped and where, how many were open, how many unclear. */
export function totalsSentence(visits: readonly Visit[]): string {
  const n = visits.length;
  const groups = groupsOf(visits);
  const said: Array<[number, string]> = [];
  for (const g of groups.filter((x) => x.outcome === "stopped")) {
    const step = shutStep(g.visits[0]!)!;
    said.push([
      g.visits.length,
      `it stopped at ${shortStep(step.step)}${byRules(step) ? ", where the shop\u2019s own rules for robots ask machines to keep out" : ""}`,
    ]);
  }
  const open = groups.find((g) => g.outcome === "open");
  if (open) said.push([open.visits.length, "every step it checked was open"]);
  const unclear = groups.find((g) => g.outcome === "unclear");
  if (unclear) said.push([unclear.visits.length, "it could not tell"]);
  if (!said.length) return "";
  if (n === 1) return `${said[0]![1][0]!.toUpperCase()}${said[0]![1].slice(1)}.`;
  const parts = said.map(
    ([k, words], i) => `${i === 0 ? `At ${k} of the ${n}` : `at ${k}`} ${words}`,
  );
  return `${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join("; ")}; and ${parts.at(-1)}`}.`;
}

/** The steps that no shop's visit tried, and the steps only some visits tried. */
function reach(visits: readonly Visit[]) {
  const names = visits[0]?.steps.map((s) => s.step) ?? [];
  const tried = names.map(
    (_, i) => visits.filter((v) => v.steps[i] && v.steps[i]!.state !== "not_tried").length,
  );
  return { names, tried };
}

/**
 * The limits in short, for the first screen. Each sentence is counted from the visits or repeats
 * one of the limits the server sent, so it stays true when the shopper starts to press buttons.
 */
export function shortLimits(visits: readonly Visit[], limits: readonly string[]): string[] {
  const out: string[] = [];
  const days = daysOf(visits);
  const n = visits.length;
  if (days.newest)
    out.push(
      days.oneDay
        ? `One visit to ${n === 1 ? "the shop" : "each shop"}, on ${days.newest}.`
        : `One visit to each shop, the newest on ${days.newest}.`,
    );
  const { tried } = reach(visits);
  const never = tried.map((k, i) => (k === 0 ? i + 1 : 0)).filter(Boolean);
  const some = tried.map((k, i) => (k > 0 && k < n ? i + 1 : 0)).filter(Boolean);
  if (never.length)
    out.push(
      `${plural(never.length, "Step", "Steps")} ${listed(never.map(String))} ${plural(never.length, "was", "were")} not tried at any shop.`,
    );
  else if (some.length)
    out.push(
      `${plural(some.length, "Step", "Steps")} ${listed(some.map(String))} ${plural(some.length, "was", "were")} not tried at every shop.`,
    );
  if (limits.some((l) => /chosen because they let a named reader in/.test(l)))
    out.push("The shops were chosen for letting a named reader in.");
  return out;
}

/**
 * How the shops were chosen, from the limit the server sent, to stand beside "Let in": the
 * limit's own words up to its first comma.
 */
export function chosenLimit(limits: readonly string[]): string | null {
  const limit = limits.find((l) => /chosen because they let a named reader in/.test(l));
  return limit ? `${limit.split(",")[0]!.replace(/\.$/, "")}.` : null;
}

export interface ChartRow {
  n: number;
  step: string;
  question: string | null;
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
  const { names, tried } = reach(visits);
  const rows: ChartRow[] = [];
  const untried: Chart["untried"] = [];
  names.forEach((step, i) => {
    if (tried[i] === 0) {
      untried.push({ n: i + 1, step });
      return;
    }
    const counts: Record<StepState, number> = { open: 0, unclear: 0, shut: 0, not_tried: 0 };
    for (const v of visits) counts[v.steps[i]?.state ?? "not_tried"]++;
    rows.push({ n: i + 1, step, question: stepQuestion(step), counts });
  });
  return { whole: tallyOf(visits), rows, untried };
}

/** The sentence under the count's headline. */
export function countSentences(visits: readonly Visit[]): string[] {
  const tally = tallyOf(visits);
  const stops = groupsOf(visits).filter((g) => g.outcome === "stopped");
  const out: string[] = [];
  const shops = (k: number) => `${k} ${plural(k, "shop", "shops")}`;
  if (stops.length === 1) {
    const step = shutStep(stops[0]!.visits[0]!)!;
    out.push(
      `At ${shops(tally.stopped)} the shopper stopped at ${shortStep(step.step)}${byRules(step) ? ", as the shop\u2019s own rules ask" : ""}.`,
    );
  } else if (stops.length > 1) {
    out.push(`At ${shops(tally.stopped)} a step was shut, and the shopper stopped there.`);
  }
  if (tally.unclear)
    out.push(
      `At ${tally.stopped ? "the other " : ""}${shops(tally.unclear)} no step was shut and at least one was unclear.`,
    );
  out.push("In the rows below, each mark is one shop.");
  return out;
}

export interface Note {
  figure: number;
  lead: string;
  rest: string;
}

/** Whether any visit went past the buy button, which the shopper only does by pressing it. */
const pressed = (visits: readonly Visit[]) =>
  visits.some((v) => v.steps.some((s) => s.step === STEP_WORDS.basket && s.state !== "not_tried"));

/** The findings printed under the count. Each appears only when the visits bear it out. */
export function notesOf(visits: readonly Visit[]): Note[] {
  const notes: Note[] = [];
  const at = (step: string, state: StepState) =>
    visits.filter((v) => v.steps.some((s) => s.step === step && s.state === state)).length;
  const shops = (k: number) => `${k} ${plural(k, "shop", "shops")}`;

  const rules = STEP_WORDS.basket_rules;
  const shut = at(rules, "shut");
  if (shut) {
    const only = groupsOf(visits).filter((g) => g.outcome === "stopped").length === 1;
    const open = at(rules, "open");
    const unclear = at(rules, "unclear");
    const others =
      open && unclear
        ? ` At ${shops(open)} the rules let machines open it, and at ${unclear} the shopper could not tell.`
        : open
          ? ` At ${shops(open)} the rules let machines open it.`
          : unclear
            ? ` At ${shops(unclear)} the shopper could not tell.`
            : "";
    notes.push({
      figure: shut,
      lead: only
        ? "The basket is the only step where the shopper stopped."
        : `At ${shops(shut)} the shopper stopped at the basket.`,
      rest: `${only ? `At ${shops(shut)} the` : "There the"} shop\u2019s rules for robots ask machines not to open the basket. A shop is free to set that rule, and a shopper that obeys it stops here.${others}`,
    });
  }

  const reasons = visits.flatMap((v) =>
    v.steps.filter((s) => s.step === STEP_WORDS.buy && s.state === "unclear").map((s) => s.why),
  );
  if (reasons.length) {
    const notToday = reasons.filter((w) => /cannot be bought today/.test(w));
    const choice = reasons.filter((w) => /until .+ is (chosen|given)/.test(w));
    const cookie = reasons.filter((w) =>
      /cookie box stood in front of the page and was left unanswered/.test(w),
    );
    const sorted =
      notToday.length + choice.length + cookie.length === reasons.length &&
      new Set([...notToday, ...choice, ...cookie]).size === new Set(reasons).size;
    const parts = [
      ...(notToday.length
        ? [`At ${notToday.length} the page said the product could not be bought that day.`]
        : []),
      ...(choice.length
        ? [`At ${choice.length} a choice had to be made or a detail given first.`]
        : []),
      ...(cookie.length
        ? [`At ${cookie.length} a cookie box stood in front of the page and was left unanswered.`]
        : []),
    ];
    notes.push({
      figure: reasons.length,
      lead: `The buy button was unclear at ${shops(reasons.length)}.`,
      rest: sorted
        ? `${parts.join(" ")} None of these is a fault.`
        : "Each shop\u2019s record gives the reason. Unclear is not a fault.",
    });
  }

  const boxes = visits.filter((v) => v.cookieBox).length;
  if (boxes)
    notes.push({
      figure: boxes,
      lead: `A cookie box stood in front of the page at ${shops(boxes)}.`,
      rest: pressed(visits)
        ? ""
        : "The shopper pressed nothing, so every cookie box was left unanswered.",
    });
  return notes;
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

/** The sentence under the frame a paying shop would see. */
export function frameNote(looked: Looked): string {
  const rivals = "The three rival rows are empty because no rivals have been chosen.";
  if (looked.kind === "visit")
    return `Row one is ${looked.visit.shop}, the shop you last looked up, as the shopper found it. ${rivals}`;
  if (looked.kind === "unvisited")
    return `Row one is ${looked.shop}, the shop you last looked up. This page holds no record for it, so its row is empty. ${rivals}`;
  return `Row one fills in when you look up a shop that has been visited. ${rivals}`;
}

/** The sentence under the answer an agent would get. */
export function agentNote(looked: Looked, shown: Visit): string {
  if (looked.kind === "unvisited") return "This is the answer for the shop you last looked up.";
  if (looked.kind === "visit")
    return "This is the answer for the shop you last looked up. It comes from one dated visit.";
  return `This is the answer for ${shown.shop}, the record at the top of this page. It comes from one dated visit.`;
}

/** Why no answer here says a purchase went through, in words the visits bear out. */
export function noPurchaseSentence(visits: readonly Visit[]): string {
  const { tried } = reach(visits);
  const never = tried.map((k, i) => (k === 0 ? i + 1 : 0)).filter(Boolean);
  return never.length
    ? `${plural(never.length, "Step", "Steps")} ${listed(never.map(String))} ${plural(never.length, "was", "were")} not tried, so none of these answers says that a purchase went through.`
    : "The shopper never pays, so none of these answers says that a purchase went through.";
}

/** Whether the shopper went past the buy button on this visit, which it only does by pressing it. */
const pressedOn = (v: Visit) =>
  v.steps.some((s) => s.step === STEP_WORDS.basket && s.state !== "not_tried");

/** What the record says about a cookie box, or nothing when the visit does not say. */
export function cookieWords(v: Visit): string | null {
  if (v.cookieBox === null) return null;
  if (!v.cookieBox) return "none stood in front of the page";
  return pressedOn(v)
    ? "stood in front of the page"
    : "stood in front of the page and was left unanswered";
}

const when = (days: Days) => (days.newest ? ` ${days.oneDay ? "on" : "up to"} ${days.newest}` : "");

/** The heading over the list of every shop. */
export const listHeading = (visits: readonly Visit[]) =>
  `The ${visits.length} ${plural(visits.length, "shop", "shops")} visited${when(daysOf(visits))}, by outcome.`;

/** The label over the count. */
export function countLabel(visits: readonly Visit[]): string {
  const days = daysOf(visits);
  const n = visits.length;
  return `The count across ${n === 1 ? "the 1 shop" : `all ${n} shops`}${days.newest ? `, ${days.oneDay ? "" : "up to "}${days.newest}` : ""}`;
}

/** Where every figure on the page comes from. */
export function figuresSentence(visits: readonly Visit[]): string {
  const days = daysOf(visits);
  const n = visits.length;
  const from = !days.newest
    ? "the shopper\u2019s visits"
    : days.oneDay
      ? `the trial of ${days.newest}`
      : `visits made up to ${days.newest}`;
  return `Every figure on this page comes from ${from}: ${n} ${plural(n, "shop", "shops")}, one product page each, one visit.`;
}

/** The words beside the three counts of the whole visit. */
export function wholeWords(visits: readonly Visit[]): Record<Outcome, string> {
  const open = groupsOf(visits).find((g) => g.outcome === "open");
  return {
    open: open
      ? open.title.replace(/^Open/, "open").replace(" checked steps", "")
      : "open at every step tried",
    unclear: "none shut, some unclear",
    stopped: "stopped at a shut step",
  };
}

/** The question the first row of the count answers. */
export function wholeQuestion(visits: readonly Visit[]): string {
  const tried = new Set(visits.map((v) => triedSteps(v).length));
  const k = [...tried][0];
  return tried.size === 1 && k! > 1
    ? `How far did the shopper get at each shop, over the ${k} steps it could check?`
    : "How far did the shopper get at each shop?";
}

/** The words over the records the page opens with. */
export const picksCaption = (examples: number) =>
  examples > 1
    ? `Or read one of these ${numberWord(examples)}, picked to show one of each outcome.`
    : "Or read this record.";
