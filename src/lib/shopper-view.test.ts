import { describe, expect, it } from "vitest";
import { STEPS, buyAnswer, recordLimits, visitRow, type VisitRow } from "@/lib/api/shop-visit";
import {
  agentName,
  agentNote,
  briefOf,
  chartOf,
  chosenLimit,
  cookieWords,
  countLabel,
  countSentences,
  dayWords,
  daysOf,
  examplesOf,
  figuresSentence,
  findShop,
  frameNote,
  groupsOf,
  listHeading,
  noPurchaseSentence,
  notesOf,
  numberWord,
  outcomeOf,
  picksCaption,
  shopperName,
  shopsWords,
  shortLimits,
  shortStep,
  shutStep,
  stepQuestion,
  tallyOf,
  totalsSentence,
  triedSteps,
  typo,
  untriedSteps,
  verdictOf,
  verdictText,
  visitedWords,
  visitsOf,
  wholeQuestion,
  wholeWords,
  type Visit,
} from "./shopper-view";

// Every shop here is made up. No real shop's name or result belongs in this repository.
const STATE = { O: "open", X: "shut", "?": "unclear", "-": "not_tried" } as const;
type Letter = keyof typeof STATE;

const WHY: Record<string, Partial<Record<Letter, string>>> = {
  let_in: { O: "The page opened for a shopper that gave its real name." },
  product: { O: 'Named "Blue Kettle" in the main heading.' },
  price: {
    O: "\u00a312.00 on the page and in the shop's data for machines.",
    "?": "The first price beside the product's name is \u00a34.00. The shop's data for machines says \u00a39.00.",
    X: "The shop refused to show a price to a machine.",
  },
  buy: {
    O: 'A button named "Add to basket".',
    "?": "No buy button until Size is given.",
  },
  basket_rules: {
    O: "The shop's rules for robots let machines open /basket.",
    "?": 'The basket opens from "Bag", which has no address to check against the shop\'s rules.',
    X: "The shop's rules for robots ask machines not to open /basket. A shopper that obeys them stops here.",
  },
  basket: { O: "The product went into the basket.", "?": "The basket did not say what it held." },
  checkout: { O: "The first page of the checkout opened without an account." },
};

/** A visit written as seven letters, one a step: O open, X shut, ? unclear, - not tried. */
function row(shop: string, letters: string, more: Partial<VisitRow> = {}): VisitRow {
  const doors = STEPS.map((step, i) => {
    const letter = letters[i] as Letter;
    return {
      step,
      state: STATE[letter],
      why:
        WHY[step]?.[letter] ?? (letter === "-" ? "Not reached." : `${step} was ${STATE[letter]}.`),
    };
  });
  const shut = doors.find((d) => d.state === "shut");
  return visitRow.parse({
    url: `https://www.${shop}/p/blue-kettle`,
    shop,
    at: "2026-12-26T18:28:11.000Z",
    agent: "ExampleBot/1.0 (+https://bot.example/about)",
    doors,
    stopped: shut ? shut.step : null,
    facts: { agentDoor: false, cookieBox: false, name: "Blue Kettle" },
    ...more,
  });
}
const NOW = Date.parse("2026-12-27T00:00:00.000Z");
const answer = (shop: string, letters: string, more: Partial<VisitRow> = {}) =>
  buyAnswer(shop, row(shop, letters, more), NOW);
const one = (shop: string, letters: string, more: Partial<VisitRow> = {}): Visit =>
  visitsOf([answer(shop, letters, more)])[0]!;

/** Five shops: three stopped at the basket by their own rules, one unclear, one open. */
const FIVE = () =>
  visitsOf([
    answer("tea.example", "OOOOX--"),
    answer("boots.example", "OOOOO--"),
    answer("lamps.example", "OOO?X--"),
    answer("maps.example", "OOO??--"),
    answer("pens.example", "OOOOX--", {
      facts: { agentDoor: false, cookieBox: true, name: "Blue Kettle" },
    }),
  ]);

describe("visitsOf", () => {
  it("keeps the answers that hold a visit, by shop name, with each step numbered", () => {
    const visits = visitsOf([
      answer("tea.example", "OOOOX--"),
      buyAnswer("unseen.example", null, NOW),
      answer("boots.example", "OOOOO--"),
    ]);
    expect(visits.map((v) => v.shop)).toEqual(["boots.example", "tea.example"]);
    expect(visits[1]!.steps.map((s) => `${s.n}${s.state[0]}`).join(" ")).toBe(
      "1o 2o 3o 4o 5s 6n 7n",
    );
    expect(visits[1]).toMatchObject({
      product: "Blue Kettle",
      page: "https://www.tea.example/p/blue-kettle",
      visitedAt: "2026-12-26T18:28:11.000Z",
      shopper: "ExampleBot/1.0 (+https://bot.example/about)",
      cookieBox: false,
      keptOut: [],
    });
    expect(visits[1]!.answer).toContain("our shopper stopped at");
  });

  it("gives a visit with missing details nothing in their place", () => {
    const [bare] = visitsOf([
      {
        shop: "bare.example",
        visited: true,
        can_buy: "not_known",
        answer: "An answer.",
        steps: [{ step: "Let in", state: "open", why: "It opened." }],
        limits: "",
      },
    ]);
    expect(bare).toMatchObject({
      product: null,
      page: null,
      visitedAt: null,
      shopper: null,
      cookieBox: null,
      keptOut: [],
    });
  });

  it("lists the named agents a shop's rules keep out of the basket", () => {
    const visit = one("tea.example", "OOOOX--", {
      named: [
        { name: "FirstBot", basket: false },
        { name: "SecondBot", basket: true },
        { name: "ThirdBot", basket: null },
      ],
    });
    expect(visit.keptOut).toEqual(["FirstBot"]);
  });
});

describe("one visit", () => {
  it("is stopped when a step is shut, unclear when none is shut and one is unclear, else open", () => {
    expect(outcomeOf(one("a.example", "OOOOX--"))).toBe("stopped");
    expect(outcomeOf(one("a.example", "OOO??--"))).toBe("unclear");
    expect(outcomeOf(one("a.example", "OOOOO--"))).toBe("open");
    expect(outcomeOf(one("a.example", "OOOOOOO"))).toBe("open");
    expect(outcomeOf(one("a.example", "?------"))).toBe("unclear");
  });

  it("is unclear, never open, when no step was tried at all", () => {
    const empty: Visit = { ...one("a.example", "OOOOO--"), steps: [] };
    expect(outcomeOf(empty)).toBe("unclear");
    expect(verdictOf(empty).before).toBe("No step was tried on this visit.");
    expect(verdictOf(empty).sub).toEqual([]);
  });

  it("splits the steps into those tried and those not tried, from the record", () => {
    const early = one("a.example", "OOOOO--");
    expect(triedSteps(early).map((s) => s.n)).toEqual([1, 2, 3, 4, 5]);
    expect(untriedSteps(early).map((s) => s.n)).toEqual([6, 7]);
    const pressed = one("a.example", "OOOOOO?");
    expect(triedSteps(pressed).map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(untriedSteps(pressed)).toEqual([]);
    expect(shutStep(early)).toBeNull();
    expect(shutStep(one("a.example", "OOOOX--"))?.n).toBe(5);
  });

  it("says in a few words how the visit went", () => {
    expect(briefOf(one("a.example", "OOOOX--"))).toBe(
      "stopped at the basket by the shop\u2019s rules",
    );
    expect(briefOf(one("a.example", "OOX----"))).toBe("stopped at the price");
    expect(briefOf(one("a.example", "OOO??--"))).toBe("no step shut, 2 unclear");
    expect(briefOf(one("a.example", "OOOOO--"))).toBe("open at all 5 checked steps");
    expect(briefOf(one("a.example", "OOOOOOO"))).toBe("open at all 7 checked steps");
    expect(
      briefOf({
        ...one("a.example", "OOOOO--"),
        steps: [{ n: 1, step: "Let in", state: "open", why: "x" }],
      }),
    ).toBe("open at the 1 checked step");
  });

  it("says a stop at the basket was the shop's own rule, and that the shop is free to set it", () => {
    const said = verdictOf(one("a.example", "OOOOX--"));
    expect(said.outcome).toBe("stopped");
    expect(`${said.before}${said.where}${said.after}`).toBe(
      "The shopper stopped at step 5 of 7, the basket, as the shop\u2019s own rules ask.",
    );
    expect(said.where).toBe("step 5 of 7, the basket");
    expect(said.sub).toEqual([
      "A shop is free to set that rule, and a shopper that obeys it stops here.",
    ]);
  });

  it("names the unclear steps before a stop, and says unclear is not a fault", () => {
    expect(verdictOf(one("a.example", "OO??X--")).sub).toEqual([
      "A shop is free to set that rule, and a shopper that obeys it stops here.",
      "Before that, the shopper could not tell at step 3, the price, and step 4, the buy button. Unclear is not a fault.",
    ]);
    expect(verdictOf(one("a.example", "OOO?X--")).sub[1]).toBe(
      "Before that, the shopper could not tell at step 4, the buy button. Unclear is not a fault.",
    );
  });

  it("does not put a stop at another step down to the shop's rules", () => {
    const visit = one("a.example", "OOX----");
    expect(verdictText(visit)).toBe("The shopper stopped at step 3 of 7, the price.");
    expect(verdictOf(visit).sub).toEqual([]);
  });

  it("gives no reason from the record in the sentences under the headline", () => {
    for (const letters of ["OOOOX--", "OO??X--", "OOO??--", "OOOOO--", "OOX----"]) {
      const visit = one("a.example", letters);
      const reasons = visit.steps.map((s) => s.why);
      for (const sentence of verdictOf(visit).sub) expect(reasons).not.toContain(sentence);
    }
  });

  it("counts the open and unclear steps when none was shut", () => {
    const said = verdictOf(one("a.example", "OOO??--"));
    expect(said.outcome).toBe("unclear");
    expect(said.before).toBe(
      "No step was shut. 3 of the 5 checked steps were open and 2 were unclear.",
    );
    expect(said.sub).toEqual([
      "The shopper could not tell at step 4, the buy button, and step 5, the basket. Unclear is not a fault.",
    ]);
    expect(verdictOf(one("a.example", "?------")).before).toBe(
      "No step was shut. The one step checked was unclear.",
    );
    const none = one("a.example", "O?-----");
    expect(
      verdictOf({
        ...none,
        steps: none.steps.map((s) => (s.n === 1 ? { ...s, state: "unclear" as const } : s)),
      }).before,
    ).toBe("No step was shut. All 2 checked steps were unclear.");
    expect(verdictOf(one("a.example", "O?-----")).before).toBe(
      "No step was shut. 1 of the 2 checked steps was open and 1 was unclear.",
    );
  });

  it("says every step tried was open, and which steps were left alone", () => {
    const five = verdictOf(one("a.example", "OOOOO--"));
    expect(five.outcome).toBe("open");
    expect(five.before).toBe("Every step the shopper could check was open, 5 of 5.");
    expect(five.sub).toEqual(["Steps 6 and 7 were not tried in this trial."]);
    const six = verdictOf({
      ...one("a.example", "OOOOOO?"),
      steps: one("a.example", "OOOOOO?").steps.map((s) =>
        s.n === 7 ? { ...s, state: "not_tried" as const } : s,
      ),
    });
    expect(six.sub).toEqual(["Step 7 was not tried in this trial."]);
    const seven = verdictOf(one("a.example", "OOOOOOO"));
    expect(seven.before).toBe("Every step the shopper could check was open, 7 of 7.");
    expect(seven.sub).toEqual([]);
  });
});

describe("every visit together", () => {
  it("counts the three outcomes", () => {
    expect(tallyOf(FIVE())).toEqual({ shops: 5, stopped: 3, unclear: 1, open: 1 });
    expect(tallyOf([])).toEqual({ shops: 0, stopped: 0, unclear: 0, open: 0 });
  });

  it("groups by outcome: stopped first, then unclear, then open, each by shop name", () => {
    const groups = groupsOf(FIVE());
    expect(groups.map((g) => [g.title, g.visits.map((v) => v.shop)])).toEqual([
      [
        "Stopped at the basket by the shop\u2019s rules",
        ["lamps.example", "pens.example", "tea.example"],
      ],
      ["No step shut, some unclear", ["maps.example"]],
      ["Open at all five checked steps", ["boots.example"]],
    ]);
    expect(groups[0]!.note).toBe(
      "A shop is free to set that rule, and a shopper that obeys it stops here.",
    );
    expect(groups.slice(1).map((g) => g.note)).toEqual([null, null]);
    expect(groups.map((g) => g.outcome)).toEqual(["stopped", "unclear", "open"]);
  });

  it("makes one group for each step that stopped the shopper, the commonest first", () => {
    const groups = groupsOf(
      visitsOf([
        answer("a.example", "OOX----"),
        answer("b.example", "OOOOX--"),
        answer("c.example", "OOOOX--"),
        answer("d.example", "X------"),
      ]),
    );
    expect(groups.map((g) => [g.title, g.visits.length, g.note !== null])).toEqual([
      ["Stopped at the basket by the shop\u2019s rules", 2, true],
      ["Stopped at being let in", 1, false],
      ["Stopped at the price", 1, false],
    ]);
    expect(new Set(groups.map((g) => g.key)).size).toBe(3);
  });

  it("does not say all five when the open visits tried different numbers of steps", () => {
    const title = (answers: ReturnType<typeof answer>[]) =>
      groupsOf(visitsOf(answers)).find((g) => g.outcome === "open")!.title;
    expect(title([answer("a.example", "OOOOO--"), answer("b.example", "OOOOOOO")])).toBe(
      "Open at every step tried",
    );
    expect(title([answer("a.example", "OOOOOOO"), answer("b.example", "OOOOOOO")])).toBe(
      "Open at all seven checked steps",
    );
    expect(groupsOf([])).toEqual([]);
  });

  it("writes the sentence of totals from the counts", () => {
    expect(totalsSentence(FIVE())).toBe(
      "At 3 of the 5 it stopped at the basket, where the shop\u2019s own rules for robots ask machines to keep out; at 1 every step it checked was open; and at 1 it could not tell.",
    );
    expect(
      totalsSentence(visitsOf([answer("a.example", "OOOOO--"), answer("b.example", "OOOOO--")])),
    ).toBe("At 2 of the 2 every step it checked was open.");
    expect(
      totalsSentence(
        visitsOf([
          answer("a.example", "OOX----"),
          answer("b.example", "OOOOX--"),
          answer("c.example", "OOOOX--"),
          answer("d.example", "OOO?O--"),
        ]),
      ),
    ).toBe(
      "At 2 of the 4 it stopped at the basket, where the shop\u2019s own rules for robots ask machines to keep out; at 1 it stopped at the price; and at 1 it could not tell.",
    );
    expect(totalsSentence([])).toBe("");
  });

  it("writes the sentence of totals for a single shop without counting it", () => {
    expect(totalsSentence(visitsOf([answer("a.example", "OOOOX--")]))).toBe(
      "It stopped at the basket, where the shop\u2019s own rules for robots ask machines to keep out.",
    );
    expect(totalsSentence(visitsOf([answer("a.example", "OOOOO--")]))).toBe(
      "Every step it checked was open.",
    );
    expect(totalsSentence(visitsOf([answer("a.example", "OOO?O--")]))).toBe("It could not tell.");
  });

  it("counts each step, and sets apart the steps nobody tried", () => {
    const chart = chartOf(FIVE());
    expect(chart.whole).toEqual({ shops: 5, stopped: 3, unclear: 1, open: 1 });
    expect(chart.rows.map((r) => r.n)).toEqual([1, 2, 3, 4, 5]);
    expect(chart.rows[3]).toMatchObject({
      step: "Buy button found",
      question: "Could it find a button or a link for buying?",
      counts: { open: 3, unclear: 2, shut: 0, not_tried: 0 },
    });
    expect(chart.rows[4]!.counts).toEqual({ open: 1, unclear: 1, shut: 3, not_tried: 0 });
    expect(chart.untried).toEqual([
      { n: 6, step: "Item in the basket" },
      { n: 7, step: "Checkout reached as a guest" },
    ]);
    for (const r of chart.rows)
      expect(Object.values(r.counts).reduce((a, b) => a + b, 0)).toBe(chart.whole.shops);
  });

  it("draws steps 6 and 7 as ordinary rows once any visit tried them", () => {
    const chart = chartOf(
      visitsOf([
        answer("a.example", "OOOOOO?"),
        answer("b.example", "OOOOX--"),
        answer("c.example", "OOOOOOO"),
      ]),
    );
    expect(chart.untried).toEqual([]);
    expect(chart.rows.map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(chart.rows[5]!.counts).toEqual({ open: 2, unclear: 0, shut: 0, not_tried: 1 });
    expect(chart.rows[6]!.counts).toEqual({ open: 1, unclear: 1, shut: 0, not_tried: 1 });
    // A visit that holds fewer steps than the others counts as not tried at the steps it lacks.
    const short = one("d.example", "OOOOOOO");
    const mixed = chartOf([
      one("c.example", "OOOOOOO"),
      { ...short, steps: short.steps.slice(0, 6) },
    ]);
    expect(mixed.rows[6]!.counts).toEqual({ open: 1, unclear: 0, shut: 0, not_tried: 1 });
    expect(chartOf([])).toEqual({
      whole: { shops: 0, stopped: 0, unclear: 0, open: 0 },
      rows: [],
      untried: [],
    });
  });

  it("writes the sentences under the count from what was counted", () => {
    expect(countSentences(FIVE())).toEqual([
      "At 3 shops the shopper stopped at the basket, as the shop\u2019s own rules ask.",
      "At the other 1 shop no step was shut and at least one was unclear.",
      "In the rows below, each mark is one shop.",
    ]);
    expect(
      countSentences(visitsOf([answer("a.example", "OOX----"), answer("b.example", "OOOOX--")])),
    ).toEqual([
      "At 2 shops a step was shut, and the shopper stopped there.",
      "In the rows below, each mark is one shop.",
    ]);
    expect(countSentences(visitsOf([answer("a.example", "OOX----")]))[0]).toBe(
      "At 1 shop the shopper stopped at the price.",
    );
    expect(countSentences(visitsOf([answer("a.example", "OOO?O--")]))).toEqual([
      "At 1 shop no step was shut and at least one was unclear.",
      "In the rows below, each mark is one shop.",
    ]);
  });
});

describe("dates and names", () => {
  it("writes a day and a time the way the page shows them", () => {
    expect(dayWords("2026-12-26")).toBe("26 December 2026");
    expect(dayWords("2027-01-05")).toBe("5 January 2027");
    expect(visitedWords("2026-12-26T18:28:11.881Z")).toBe("2026-12-26 18:28 UTC");
  });

  it("shows the day of the newest visit, and whether every visit was made that day", () => {
    expect(daysOf(FIVE())).toEqual({ newest: "26 December 2026", oneDay: true });
    const later = visitsOf([
      answer("a.example", "OOOOO--"),
      answer("b.example", "OOOOO--", { at: "2027-01-03T09:00:00.000Z" }),
    ]);
    expect(daysOf(later)).toEqual({ newest: "3 January 2027", oneDay: false });
    expect(daysOf([])).toEqual({ newest: null, oneDay: false });
    expect(daysOf([{ ...one("a.example", "OOOOO--"), visitedAt: "not a day" }])).toEqual({
      newest: null,
      oneDay: false,
    });
  });

  it("gives the shopper's name from the newest visit, without the address it carries", () => {
    expect(shopperName(FIVE())).toBe("ExampleBot/1.0");
    expect(
      shopperName(
        visitsOf([
          answer("a.example", "OOOOO--"),
          answer("b.example", "OOOOO--", {
            at: "2027-01-03T09:00:00.000Z",
            agent: "ExampleBot/2.0 (+https://bot.example/about)",
          }),
        ]),
      ),
    ).toBe("ExampleBot/2.0");
    expect(shopperName([{ ...one("a.example", "OOOOO--"), shopper: null }])).toBeNull();
    expect(shopperName([{ ...one("a.example", "OOOOO--"), visitedAt: null }])).toBe(
      "ExampleBot/1.0",
    );
    const undated = { ...one("a.example", "OOOOO--"), visitedAt: null, shopper: "OldBot/0.9" };
    const dated = one("b.example", "OOOOO--");
    expect(shopperName([undated, dated])).toBe("ExampleBot/1.0");
    expect(shopperName([dated, undated])).toBe("ExampleBot/1.0");
    expect(shopperName([])).toBeNull();
  });

  it("writes small numbers and shop counts as words", () => {
    expect(numberWord(5)).toBe("five");
    expect(numberWord(0)).toBe("no");
    expect(numberWord(31)).toBe("31");
    expect(shopsWords(31)).toBe("31 online shops");
    expect(shopsWords(1)).toBe("1 online shop");
  });

  it("names a step in plain words, and keeps the name of a step it does not know", () => {
    expect(shortStep("Basket open to machines")).toBe("the basket");
    expect(shortStep("Item in the basket")).toBe("putting the item in the basket");
    expect(shortStep("A new step")).toBe("\u201cA new step\u201d");
    expect(stepQuestion("Let in")).toBe(
      "Did the shop let a named AI shopper open the product page?",
    );
    expect(stepQuestion("A new step")).toBeNull();
  });

  it("makes straight quote marks typographic and changes no word", () => {
    expect(typo('Named "Blue Kettle" in the shop\'s main heading.')).toBe(
      "Named \u201cBlue Kettle\u201d in the shop\u2019s main heading.",
    );
    expect(typo('A 12" pan')).toBe('A 12" pan');
    expect(typo("No marks here.")).toBe("No marks here.");
  });
});

describe("the limits in short", () => {
  const limits = (visits: Visit[]) =>
    recordLimits(
      visits.map((v) => ({
        shop: v.shop,
        visited: true,
        can_buy: "not_known",
        answer: v.answer,
        steps: v.steps,
        limits: "",
      })),
    );

  it("says one visit each, the steps nobody tried, and how the shops were chosen", () => {
    const visits = FIVE();
    expect(shortLimits(visits, limits(visits))).toEqual([
      "One visit to each shop, on 26 December 2026.",
      "Steps 6 and 7 were not tried at any shop.",
      "The shops were chosen for letting a named reader in.",
    ]);
  });

  it("stays true once the shopper presses buttons at some shops", () => {
    const visits = visitsOf([
      answer("a.example", "OOOOOO?"),
      answer("b.example", "OOOOX--", { at: "2026-12-28T10:00:00.000Z" }),
    ]);
    expect(shortLimits(visits, limits(visits))).toEqual([
      "One visit to each shop, the newest on 28 December 2026.",
      "Steps 6 and 7 were not tried at every shop.",
      "The shops were chosen for letting a named reader in.",
    ]);
    const all = visitsOf([answer("a.example", "OOOOOOO")]);
    expect(shortLimits(all, [])).toEqual(["One visit to the shop, on 26 December 2026."]);
  });

  it("says a single step was not tried in the singular", () => {
    const visits = visitsOf([answer("a.example", "OOOOOO?"), answer("b.example", "OOOOOO?")]).map(
      (v) => ({
        ...v,
        steps: v.steps.map((s) => (s.n === 7 ? { ...s, state: "not_tried" as const } : s)),
      }),
    );
    expect(shortLimits(visits, [])[1]).toBe("Step 7 was not tried at any shop.");
    const some = [visits[0]!, one("b.example", "OOOOOO?")];
    expect(shortLimits(some, [])[1]).toBe("Step 7 was not tried at every shop.");
  });

  it("lists three or more steps with one and", () => {
    const visits = visitsOf([answer("a.example", "OOX----"), answer("b.example", "OOOOOOO")]);
    expect(shortLimits(visits, [])[1]).toBe("Steps 4, 5, 6 and 7 were not tried at every shop.");
  });

  it("leaves out the date when no visit is dated", () => {
    expect(shortLimits([{ ...one("a.example", "OOOOOOO"), visitedAt: null }], [])).toEqual([]);
  });

  it("repeats how the shops were chosen only while the server's limits say so", () => {
    const visits = FIVE();
    expect(chosenLimit(limits(visits))).toBe(
      "These shops were chosen because they let a named reader in.",
    );
    expect(chosenLimit(["The shops were chosen because they let a named reader in."])).toBe(
      "The shops were chosen because they let a named reader in.",
    );
    expect(chosenLimit(["One visit."])).toBeNull();
    expect(shortLimits(visits, ["One visit."])).not.toContain(
      "The shops were chosen for letting a named reader in.",
    );
  });

  it("says why no answer means a purchase went through, in words the visits bear out", () => {
    expect(noPurchaseSentence(FIVE())).toBe(
      "Steps 6 and 7 were not tried, so none of these answers says that a purchase went through.",
    );
    expect(noPurchaseSentence(visitsOf([answer("a.example", "OOOOOOO")]))).toBe(
      "The shopper never pays, so none of these answers says that a purchase went through.",
    );
    const seventh = visitsOf([answer("a.example", "OOOOOO?")]).map((v) => ({
      ...v,
      steps: v.steps.map((s) => (s.n === 7 ? { ...s, state: "not_tried" as const } : s)),
    }));
    expect(noPurchaseSentence(seventh)).toBe(
      "Step 7 was not tried, so none of these answers says that a purchase went through.",
    );
  });
});

describe("the findings under the count", () => {
  it("says the basket is the only step that stopped the shopper, and that a shop may set that rule", () => {
    const [basket] = notesOf(FIVE());
    expect(basket).toEqual({
      figure: 3,
      lead: "The basket is the only step where the shopper stopped.",
      rest: "At 3 shops the shop\u2019s rules for robots ask machines not to open the basket. A shop is free to set that rule, and a shopper that obeys it stops here. At 1 shop the rules let machines open it, and at 1 the shopper could not tell.",
    });
  });

  it("does not call the basket the only stop when another step stopped the shopper too", () => {
    const [basket] = notesOf(
      visitsOf([answer("a.example", "OOX----"), answer("b.example", "OOOOX--")]),
    );
    expect(basket).toEqual({
      figure: 1,
      lead: "At 1 shop the shopper stopped at the basket.",
      rest: "There the shop\u2019s rules for robots ask machines not to open the basket. A shop is free to set that rule, and a shopper that obeys it stops here.",
    });
  });

  it("adds what the other shops' rules said only where there were such shops", () => {
    const rest = (answers: ReturnType<typeof answer>[]) => notesOf(visitsOf(answers))[0]!.rest;
    expect(rest([answer("a.example", "OOOOX--"), answer("b.example", "OOOOO--")])).toMatch(
      /stops here\. At 1 shop the rules let machines open it\.$/,
    );
    expect(rest([answer("a.example", "OOOOX--"), answer("b.example", "OOOO?--")])).toMatch(
      /stops here\. At 1 shop the shopper could not tell\.$/,
    );
  });

  it("sorts the unclear buy buttons into kinds when every reason falls into one", () => {
    const visits = visitsOf([
      answer("a.example", "OOO?O--"),
      answer("b.example", "OOO?O--"),
      answer("c.example", "OOO?O--"),
      answer("d.example", "OOO?O--"),
    ]).map((v, i) => ({
      ...v,
      cookieBox: i === 2,
      steps: v.steps.map((s) =>
        s.n !== 4
          ? s
          : {
              ...s,
              why: [
                "No buy button until Size is given.",
                "No buy button to press today. The page says the product cannot be bought today.",
                "No button for buying was found. A cookie box stood in front of the page and was left unanswered.",
                '"Add to bag" is there but switched off, until Colour is chosen.',
              ][i]!,
            },
      ),
    }));
    const notes = notesOf(visits);
    expect(notes[0]).toEqual({
      figure: 4,
      lead: "The buy button was unclear at 4 shops.",
      rest: "At 1 the page said the product could not be bought that day. At 2 a choice had to be made or a detail given first. At 1 a cookie box stood in front of the page and was left unanswered. None of these is a fault.",
    });
    expect(notes[1]).toEqual({
      figure: 1,
      lead: "A cookie box stood in front of the page at 1 shop.",
      rest: "The shopper pressed nothing, so every cookie box was left unanswered.",
    });
  });

  it("gives no breakdown of the buy button when a reason is one it does not know", () => {
    const visits = visitsOf([answer("a.example", "OOO?O--")]).map((v) => ({
      ...v,
      steps: v.steps.map((s) => (s.n === 4 ? { ...s, why: "Something new happened." } : s)),
    }));
    expect(notesOf(visits)).toEqual([
      {
        figure: 1,
        lead: "The buy button was unclear at 1 shop.",
        rest: "Each shop\u2019s record gives the reason. Unclear is not a fault.",
      },
    ]);
  });

  it("gives no breakdown when one reason would be counted under two kinds", () => {
    const visits = visitsOf([answer("a.example", "OOO?O--"), answer("b.example", "OOO?O--")]).map(
      (v) => ({
        ...v,
        steps: v.steps.map((s) =>
          s.n === 4
            ? {
                ...s,
                why: "No buy button until Size is given. A cookie box stood in front of the page and was left unanswered.",
              }
            : s,
        ),
      }),
    );
    expect(notesOf(visits)[0]!.rest).toBe(
      "Each shop\u2019s record gives the reason. Unclear is not a fault.",
    );
  });

  it("stops saying the shopper pressed nothing once a visit went past the buy button", () => {
    const visits = visitsOf([
      answer("a.example", "OOOOOO?", {
        facts: { agentDoor: false, cookieBox: true, name: "Blue Kettle" },
      }),
    ]);
    expect(notesOf(visits)).toEqual([
      { figure: 1, lead: "A cookie box stood in front of the page at 1 shop.", rest: "" },
    ]);
    expect(notesOf(visitsOf([answer("a.example", "OOOOO--")]))).toEqual([]);
  });
});

describe("the three records the page opens with", () => {
  it("picks one of each outcome, the commonest outcome first", () => {
    expect(examplesOf(FIVE()).map((v) => [v.shop, outcomeOf(v)])).toEqual([
      ["pens.example", "stopped"],
      ["maps.example", "unclear"],
      ["boots.example", "open"],
    ]);
  });

  it("prefers a stopped record with no unclear step, then short reasons, then the first by name", () => {
    const long = "x".repeat(101);
    const visits = visitsOf([
      answer("a.example", "OOO?X--"),
      answer("b.example", "OOOOX--"),
      answer("c.example", "OOOOX--"),
      answer("d.example", "OOOOX--"),
    ]).map((v) =>
      v.shop === "b.example"
        ? { ...v, steps: v.steps.map((s) => (s.n === 2 ? { ...s, why: long } : s)) }
        : v,
    );
    expect(examplesOf(visits).map((v) => v.shop)).toEqual(["c.example"]);
    expect(examplesOf(visits.filter((v) => v.shop < "c")).map((v) => v.shop)).toEqual([
      "b.example",
    ]);
  });

  it("takes the stopped record from the step that stopped the most shops", () => {
    const visits = visitsOf([
      answer("a.example", "OOX----"),
      answer("b.example", "OOOOX--"),
      answer("c.example", "OOOOX--"),
    ]);
    expect(examplesOf(visits).map((v) => v.shop)).toEqual(["b.example"]);
  });

  it("orders the outcomes by how many shops had each, and gives nothing for no visits", () => {
    const visits = visitsOf([
      answer("a.example", "OOOOO--"),
      answer("b.example", "OOOOO--"),
      answer("c.example", "OOOOX--"),
    ]);
    expect(examplesOf(visits).map((v) => v.shop)).toEqual(["a.example", "c.example"]);
    expect(examplesOf([])).toEqual([]);
  });
});

describe("looking a shop up", () => {
  const visits = FIVE();

  it("finds a shop however its address is typed or pasted", () => {
    for (const typed of [
      "tea.example",
      "  https://www.Tea.example/basket?x=1 ",
      "www.tea.example",
      "http://tea.example/",
      "shop.tea.example",
      "tea",
      "TEA",
    ])
      expect(findShop(visits, typed), typed).toMatchObject({
        kind: "found",
        visit: { shop: "tea.example" },
      });
  });

  it("says a shop with no visit is missing, by its own name", () => {
    expect(findShop(visits, "https://www.unseen.example/p/1")).toEqual({
      kind: "missing",
      shop: "unseen.example",
    });
    expect(findShop(visits, "tea.example.org")).toEqual({
      kind: "missing",
      shop: "tea.example.org",
    });
  });

  it("says text that is not an address is not one", () => {
    expect(findShop(visits, "shoes")).toEqual({ kind: "odd", typed: "shoes" });
    expect(findShop(visits, "<img src=x onerror=alert(1)>")).toEqual({
      kind: "odd",
      typed: "<img src=x onerror=alert(1)>",
    });
    expect(findShop(visits, "y".repeat(200))).toEqual({ kind: "odd", typed: "y".repeat(80) });
    expect(findShop(visits, "   ")).toEqual({ kind: "empty" });
  });

  it("does not guess between two shops that share a bare name", () => {
    const two = visitsOf([answer("tea.example", "OOOOO--"), answer("tea.shop.example", "OOOOO--")]);
    expect(findShop(two, "tea")).toEqual({ kind: "odd", typed: "tea" });
  });
});

describe("the sentences that follow the reader", () => {
  const [visit] = FIVE();

  it("says whose row is first in the frame a paying shop would see", () => {
    expect(frameNote({ kind: "none" })).toBe(
      "Row one fills in when you look up a shop that has been visited. The three rival rows are empty because no rivals have been chosen.",
    );
    expect(frameNote({ kind: "visit", visit: visit! })).toBe(
      "Row one is boots.example, the shop you last looked up, as the shopper found it. The three rival rows are empty because no rivals have been chosen.",
    );
    expect(frameNote({ kind: "unvisited", shop: "unseen.example" })).toBe(
      "Row one is unseen.example, the shop you last looked up. This page holds no record for it, so its row is empty. The three rival rows are empty because no rivals have been chosen.",
    );
  });

  it("says whose answer the agent section shows, and that it comes from a dated visit", () => {
    expect(agentNote({ kind: "none" }, visit!)).toBe(
      "This is the answer for boots.example, the record at the top of this page. It comes from one dated visit.",
    );
    expect(agentNote({ kind: "visit", visit: visit! }, visit!)).toBe(
      "This is the answer for the shop you last looked up. It comes from one dated visit.",
    );
    expect(agentNote({ kind: "unvisited", shop: "unseen.example" }, visit!)).toBe(
      "This is the answer for the shop you last looked up.",
    );
  });
});

describe("the words that carry the date and the counts", () => {
  const later = () =>
    visitsOf([
      answer("a.example", "OOOOO--"),
      answer("b.example", "OOOOOOO", { at: "2027-01-03T09:00:00.000Z" }),
    ]);
  const undated = (): Visit[] => [{ ...one("a.example", "OOOOO--"), visitedAt: null }];

  it("heads the list of every shop with the day, or the newest day", () => {
    expect(listHeading(FIVE())).toBe("The 5 shops visited on 26 December 2026, by outcome.");
    expect(listHeading(later())).toBe("The 2 shops visited up to 3 January 2027, by outcome.");
    expect(listHeading(undated())).toBe("The 1 shop visited, by outcome.");
  });

  it("labels the count", () => {
    expect(countLabel(FIVE())).toBe("The count across all 5 shops, 26 December 2026");
    expect(countLabel(later())).toBe("The count across all 2 shops, up to 3 January 2027");
    expect(countLabel(undated())).toBe("The count across the 1 shop");
  });

  it("says where every figure comes from", () => {
    expect(figuresSentence(FIVE())).toBe(
      "Every figure on this page comes from the trial of 26 December 2026: 5 shops, one product page each, one visit.",
    );
    expect(figuresSentence(later())).toBe(
      "Every figure on this page comes from visits made up to 3 January 2027: 2 shops, one product page each, one visit.",
    );
    expect(figuresSentence(undated())).toBe(
      "Every figure on this page comes from the shopper\u2019s visits: 1 shop, one product page each, one visit.",
    );
  });

  it("words the whole visit from what the visits tried", () => {
    expect(wholeWords(FIVE())).toEqual({
      open: "open at all five",
      unclear: "none shut, some unclear",
      stopped: "stopped at a shut step",
    });
    expect(wholeWords(later()).open).toBe("open at every step tried");
    expect(wholeWords(visitsOf([answer("a.example", "OOOOX--")])).open).toBe(
      "open at every step tried",
    );
    expect(wholeQuestion(FIVE())).toBe(
      "How far did the shopper get at each shop, over the 5 steps it could check?",
    );
    expect(wholeQuestion(later())).toBe("How far did the shopper get at each shop?");
    expect(wholeQuestion([{ ...one("a.example", "OOOOO--"), steps: [] }])).toBe(
      "How far did the shopper get at each shop?",
    );
  });

  it("says what a record holds about a cookie box, and nothing when it holds nothing", () => {
    const box = { facts: { agentDoor: false, cookieBox: true, name: "Blue Kettle" } };
    expect(cookieWords(one("a.example", "OOOOX--"))).toBe("none stood in front of the page");
    expect(cookieWords(one("a.example", "OOOOX--", box))).toBe(
      "stood in front of the page and was left unanswered",
    );
    expect(cookieWords(one("a.example", "OOOOOO?", box))).toBe("stood in front of the page");
    expect(cookieWords({ ...one("a.example", "OOOOX--"), cookieBox: null })).toBeNull();
  });

  it("gives a shopper's name without the address after it", () => {
    expect(agentName("ExampleBot/1.0 (+https://bot.example/about)")).toBe("ExampleBot/1.0");
    expect(agentName("PlainBot")).toBe("PlainBot");
  });

  it("captions the records the page opens with", () => {
    expect(picksCaption(3)).toBe("Or read one of these three, picked to show one of each outcome.");
    expect(picksCaption(2)).toBe("Or read one of these two, picked to show one of each outcome.");
    expect(picksCaption(1)).toBe("Or read this record.");
  });
});
