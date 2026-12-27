import { describe, expect, it } from "vitest";
import { STEPS, buyAnswer, recordLimits, visitRow, type VisitRow } from "@/lib/api/shop-visit";
import {
  agentName,
  assistantsOf,
  briefOf,
  buyButtonNote,
  chartOf,
  chosenNote,
  cookieWords,
  daysOf,
  examplesOf,
  figuresSentence,
  findShop,
  groupsOf,
  listHeading,
  numberWord,
  outcomeOf,
  picksCaption,
  reasonOf,
  resultSentences,
  shopperName,
  shopsWords,
  shortLimits,
  shortStep,
  shutStep,
  stepQuestion,
  tallyOf,
  triedSteps,
  typo,
  untestedSentence,
  untriedSteps,
  verdictOf,
  visitedWords,
  visitsOf,
  wholeWords,
  type Visit,
} from "./shopper-view";

// Every shop here is made up. No real shop's name or result belongs in this repository.
const STATE = { O: "open", X: "shut", "?": "unclear", "-": "not_tried" } as const;
type Letter = keyof typeof STATE;

// The shopper's own sentences (legibility-worker, src/shopper/doors.ts).
const WHY: Record<string, Partial<Record<Letter, string>>> = {
  let_in: { O: "The product page opened." },
  product: { O: 'The main heading says "Blue Kettle".' },
  price: {
    O: "\u00a312.00 on the page, which matches the price the shop gives to search engines.",
  },
  buy: {
    O: 'It found a button marked "Add to basket".',
    "?": "We found no buy button. The page asks for this first: postcode.",
  },
  basket_rules: {
    O: "The shop's website settings (its robots.txt file) let automated visitors open the basket page, /basket.",
    "?": 'The basket opens from "Bag", which has no web address for us to check.',
    X: "The shop's website settings (its robots.txt file) ask automated visitors not to open the basket page, /basket.",
  },
  basket: { O: "The product is in the basket.", "?": "The basket did not say what it held." },
  checkout: { O: "The first page of the checkout opened without an account." },
};
/** The rules of a shop that asks two assistants by name to stay out of its basket. */
const NAMED = {
  named: [
    { name: "ChatGPT-User", basket: false },
    { name: "Claude-User", basket: false },
    { name: "Perplexity-User", basket: true },
    { name: "OtherBot", basket: false },
  ],
};

/** A visit written as seven letters, one a step: O open, X shut, ? unclear, - not tried. */
function row(shop: string, letters: string, more: Partial<VisitRow> = {}): VisitRow {
  const doors = STEPS.map((step, i) => {
    const letter = letters[i] as Letter;
    return {
      step,
      state: STATE[letter],
      why:
        WHY[step]?.[letter] ??
        (letter === "-"
          ? "Our test shopper had already stopped."
          : `${step} was ${STATE[letter]}.`),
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

/** Five shops: three ask assistants to stay out of the basket, one unclear, one open. */
const FIVE = () =>
  visitsOf([
    answer("tea.example", "OOOOX--", NAMED),
    answer("boots.example", "OOOOO--"),
    answer("lamps.example", "OOO?X--", NAMED),
    answer("maps.example", "OOO??--"),
    answer("pens.example", "OOOOX--", {
      ...NAMED,
      facts: { agentDoor: false, cookieBox: true, name: "Blue Kettle" },
    }),
  ]);
const ASKED = "AI assistants are asked to stay out of the basket";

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
    expect(visits[1]!.answer).toContain("our test shopper had to stop at tea.example.");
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
    expect(verdictOf(empty)).toEqual({
      outcome: "unclear",
      headline: "Nothing was tested on this visit.",
      sub: [],
    });
    expect(briefOf(empty)).toBe("Nothing was tested");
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

  it("names the assistants asked to stay out, and says AI assistants only when one is", () => {
    const named = one("a.example", "OOOOX--", NAMED);
    expect(assistantsOf(named)).toEqual(["ChatGPT", "Claude"]);
    expect(assistantsOf(one("a.example", "OOOOX--"))).toEqual([]);
    expect(briefOf(named)).toBe(ASKED);
    expect(briefOf(one("a.example", "OOOOX--"))).toBe(
      "Automated visitors are asked to stay out of the basket",
    );
  });

  it("says in a few words how the visit went", () => {
    expect(briefOf(one("a.example", "OOX----"))).toBe("Our test shopper had to stop at the price");
    expect(briefOf(one("a.example", "OOO??--"))).toBe(
      "Not sure about the buy button or the basket",
    );
    expect(briefOf(one("a.example", "OOOOO--"))).toBe("We found nothing in the way");
  });

  it("says the basket setting is a request, and that the shop may have chosen it", () => {
    expect(verdictOf(one("a.example", "OOOOX--", NAMED))).toEqual({
      outcome: "stopped",
      headline: "This shop\u2019s website settings ask AI assistants to stay out of the basket.",
      sub: [
        "This is a request, so some assistants may still go in. One that follows it can show the product to a customer, but has to stop at the basket. The shop may have chosen this on purpose.",
      ],
    });
    expect(verdictOf(one("a.example", "OOOOX--")).headline).toBe(
      "This shop\u2019s website settings ask automated visitors to stay out of the basket.",
    );
  });

  it("names what it was not sure about before a stop", () => {
    expect(verdictOf(one("a.example", "OO??X--")).sub[1]).toBe(
      "We were also not sure about the price or the buy button.",
    );
  });

  it("does not put a stop anywhere else down to the shop's settings", () => {
    expect(verdictOf(one("a.example", "OOX----"))).toEqual({
      outcome: "stopped",
      headline: "Our test shopper had to stop at the price.",
      sub: [],
    });
  });

  it("gives no reason from the record in the sentences under the headline", () => {
    for (const letters of ["OOOOX--", "OO??X--", "OOO??--", "OOOOO--", "OOX----"]) {
      const visit = one("a.example", letters);
      const reasons = visit.steps.map((s) => s.why);
      for (const sentence of verdictOf(visit).sub) expect(reasons).not.toContain(sentence);
    }
  });

  it("says not sure is not a fault", () => {
    expect(verdictOf(one("a.example", "OOO??--"))).toEqual({
      outcome: "unclear",
      headline:
        "Nothing stopped our test shopper, but we were not sure about the buy button or the basket.",
      sub: ["This does not mean something is wrong. The reasons are below."],
    });
  });

  it("never lets a clean visit stand for a finished order", () => {
    expect(verdictOf(one("a.example", "OOOOO--"))).toEqual({
      outcome: "open",
      headline: "We found nothing in the way at this shop.",
      sub: [
        "We did not test adding to the basket or the checkout. So this does not prove that an assistant could finish an order.",
      ],
    });
    expect(verdictOf(one("a.example", "OOOOOOO")).sub).toEqual([]);
  });

  it("splits a settings reason into the sentence for the owner and the page for the web team", () => {
    expect(reasonOf(WHY.basket_rules!.X!)).toEqual({
      text: "The shop\u2019s website settings ask automated visitors, such as AI assistants, not to open the basket page.",
      page: "/basket",
    });
    expect(reasonOf(WHY.basket_rules!.O!)).toEqual({
      text: "The shop\u2019s website settings let automated visitors, such as AI assistants, open the basket page.",
      page: "/basket",
    });
    expect(reasonOf("The shop's page did not open.")).toEqual({
      text: "The shop\u2019s page did not open.",
      page: null,
    });
  });

  it("says what was not tested, or nothing", () => {
    expect(untestedSentence(untriedSteps(one("a.example", "OOX----")), " at any shop")).toBe(
      "We did not test the buy button, the basket, adding to the basket or the checkout at any shop.",
    );
    expect(untestedSentence([])).toBeNull();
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
      [ASKED, ["lamps.example", "pens.example", "tea.example"]],
      ["We could not be sure", ["maps.example"]],
      ["We found nothing in the way", ["boots.example"]],
    ]);
    expect(groups.map((g) => g.outcome)).toEqual(["stopped", "unclear", "open"]);
    expect(groupsOf([])).toEqual([]);
  });

  it("makes one group for each step that stopped the shopper, the commonest first", () => {
    const groups = groupsOf(
      visitsOf([
        answer("a.example", "OOX----"),
        answer("b.example", "OOOOX--", NAMED),
        answer("c.example", "OOOOX--"),
        answer("d.example", "X------"),
      ]),
    );
    expect(groups.map((g) => [g.title, g.visits.length])).toEqual([
      // One of the two names no assistant, so the group may not say that both do.
      ["Automated visitors are asked to stay out of the basket", 2],
      ["Our test shopper had to stop at the product page", 1],
      ["Our test shopper had to stop at the price", 1],
    ]);
    expect(new Set(groups.map((g) => g.key)).size).toBe(3);
  });

  it("writes the result in sentences from the counts", () => {
    expect(resultSentences(FIVE())).toEqual([
      "At 3 of the 5, the shop\u2019s website settings ask AI assistants to stay out of the basket.",
      "At one, we found nothing in the way.",
      "At the other one, we could not be sure.",
    ]);
    const said = (...letters: string[]) =>
      resultSentences(visitsOf(letters.map((l, i) => answer(`s${i}.example`, l))));
    expect(said("OOOOO--", "OOOOO--")).toEqual(["At all of the 2, we found nothing in the way."]);
    expect(said("OOOOO--", "OOO?O--", "OOOOO--")).toEqual([
      "At 2 of the 3, we found nothing in the way.",
      "At the other one, we could not be sure.",
    ]);
    expect(said("OOO?O--", "OOO?O--")).toEqual(["At all of the 2, we could not be sure."]);
    expect(said("OOX----", "OOOOX--", "OOOOX--")).toEqual([
      "At 2 of the 3, the shop\u2019s website settings ask automated visitors to stay out of the basket.",
      "At one, our test shopper had to stop at the price.",
    ]);
    expect(said("OOOOO--")).toEqual(["We found nothing in the way at this shop."]);
    expect(said()).toEqual([]);
  });

  it("counts each step, and sets apart the steps nobody tried", () => {
    const chart = chartOf(FIVE());
    expect(chart.whole).toEqual({ shops: 5, stopped: 3, unclear: 1, open: 1 });
    expect(chart.rows.map((r) => r.n)).toEqual([1, 2, 3, 4, 5]);
    expect(chart.rows[3]).toMatchObject({
      step: "Find the buy button",
      counts: { open: 3, unclear: 2, shut: 0, not_tried: 0 },
    });
    expect(chart.rows[4]!.counts).toEqual({ open: 1, unclear: 1, shut: 3, not_tried: 0 });
    expect(chart.untried).toEqual([
      { n: 6, step: "Put the product in the basket" },
      { n: 7, step: "Reach the checkout without an account" },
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
});

describe("dates and names", () => {
  it("writes a time the way the page shows it", () => {
    expect(visitedWords("2026-12-26T18:28:11.881Z")).toBe("26 December 2026, 18:28 UTC");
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

  it("gives the shopper's name from the newest visit, without its version or address", () => {
    expect(shopperName(FIVE())).toBe("ExampleBot");
    expect(
      shopperName(
        visitsOf([
          answer("a.example", "OOOOO--"),
          answer("b.example", "OOOOO--", {
            at: "2027-01-03T09:00:00.000Z",
            agent: "NewerBot/2.0 (+https://bot.example/about)",
          }),
        ]),
      ),
    ).toBe("NewerBot");
    expect(shopperName([{ ...one("a.example", "OOOOO--"), shopper: null }])).toBeNull();
    expect(shopperName([{ ...one("a.example", "OOOOO--"), visitedAt: null }])).toBe("ExampleBot");
    const undated = { ...one("a.example", "OOOOO--"), visitedAt: null, shopper: "OldBot/0.9" };
    const dated = one("b.example", "OOOOO--");
    expect(shopperName([undated, dated])).toBe("ExampleBot");
    expect(shopperName([dated, undated])).toBe("ExampleBot");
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
    expect(shortStep("Be allowed to open the basket")).toBe("the basket");
    expect(shortStep("Put the product in the basket")).toBe("adding to the basket");
    expect(shortStep("A new step")).toBe("\u201cA new step\u201d");
    expect(stepQuestion("Open the product page")).toBe("Can it open the product page?");
    expect(stepQuestion("A new step")).toBe("A new step");
  });

  it("makes straight quote marks typographic and changes no word", () => {
    expect(typo('The shop\'s main heading says "Blue Kettle".')).toBe(
      "The shop\u2019s main heading says \u201cBlue Kettle\u201d.",
    );
    expect(typo('A 12" pan')).toBe('A 12" pan');
    expect(typo("No marks here.")).toBe("No marks here.");
  });
});

describe("the limits in short", () => {
  it("says when, and that the shopper stopped before the basket", () => {
    expect(shortLimits(FIVE())).toEqual([
      "We did this on 26 December 2026.",
      "We stopped before the basket and did not buy anything.",
    ]);
  });

  it("stays true once the shopper presses buttons, over more than one day", () => {
    const visits = visitsOf([
      answer("a.example", "OOOOOO?"),
      answer("b.example", "OOOOX--", { at: "2026-12-28T10:00:00.000Z" }),
    ]);
    expect(shortLimits(visits)).toEqual([
      "The latest test was on 28 December 2026.",
      "We never buy anything.",
    ]);
  });

  it("leaves out the date when no visit is dated", () => {
    expect(shortLimits([{ ...one("a.example", "OOOOOOO"), visitedAt: null }])).toEqual([
      "We never buy anything.",
    ]);
  });

  it("says how the shops were picked only while the server's limits say so", () => {
    expect(chosenNote(recordLimits([answer("a.example", "OOOOO--")]))).toBe(
      "We only picked shops that allow this, so every shop says yes here.",
    );
    expect(chosenNote(["We tested one product."])).toBeNull();
  });
});

describe("why the buy button was not always found", () => {
  /** One visit for each reason, unclear at the buy button. */
  const because = (...reasons: string[]) =>
    visitsOf(reasons.map((_, i) => answer(`s${i}.example`, "OOO?O--"))).map((v, i) => ({
      ...v,
      steps: v.steps.map((s) => (s.n === 4 ? { ...s, why: reasons[i]! } : s)),
    }));

  it("sorts the reasons into kinds when every one falls into one", () => {
    expect(
      buyButtonNote(
        because(
          "We found no buy button. The page asks for this first: postcode.",
          "We found no working buy button. The page says the product cannot be bought today.",
          "We found no buy button. A cookie message was in front of the page, and our test shopper left it alone.",
          'It found a button marked "Add to bag", but it does not work until you choose this first: Colour.',
        ),
      ),
    ).toBe(
      "At 4 shops we were not sure about the buy button. At one, the product was not on sale that day, so we could not check. At two, the customer has to choose or type something first, such as a size. At one, a cookie message was in the way.",
    );
  });

  it("gives no breakdown when a reason is new, or would be counted twice", () => {
    const plain =
      "At 1 shop we were not sure about the buy button. Each shop\u2019s result gives the reason.";
    expect(buyButtonNote(because("Something new happened."))).toBe(plain);
    expect(
      buyButtonNote(
        because(
          "We found no buy button. The page asks for this first: size. A cookie message was in front of the page, and our test shopper left it alone.",
        ),
      ),
    ).toBe(plain);
  });

  it("says nothing when the button was never in doubt", () => {
    expect(buyButtonNote(visitsOf([answer("a.example", "OOOOO--")]))).toBeNull();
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
    const long = "x".repeat(126);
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

describe("the words that carry the date and the counts", () => {
  const later = () =>
    visitsOf([
      answer("a.example", "OOOOO--"),
      answer("b.example", "OOOOOOO", { at: "2027-01-03T09:00:00.000Z" }),
    ]);
  const undated = (): Visit[] => [{ ...one("a.example", "OOOOO--"), visitedAt: null }];

  it("heads the list of every shop", () => {
    expect(listHeading(FIVE())).toBe("The 5 shops we have tested");
    expect(listHeading(undated())).toBe("The one shop we have tested");
  });

  it("says where every figure comes from", () => {
    expect(figuresSentence(FIVE())).toBe(
      "All the shop results on this page come from our own tests of 5 shops on 26 December 2026.",
    );
    expect(figuresSentence(later())).toBe(
      "All the shop results on this page come from our own tests of 2 shops, the latest on 3 January 2027.",
    );
    expect(figuresSentence(undated())).toBe(
      "All the shop results on this page come from our own tests of 1 shop.",
    );
  });

  it("words the whole visit from what stopped the shopper", () => {
    expect(wholeWords(FIVE())).toEqual({
      open: "We found nothing in the way",
      unclear: "We could not be sure",
      stopped: "Ask AI assistants to stay out of the basket",
    });
    expect(
      wholeWords(visitsOf([answer("a.example", "OOX----"), answer("b.example", "OOOOX--")]))
        .stopped,
    ).toBe("Stopped our test shopper");
  });

  it("says what a record holds about a cookie message, and nothing when it holds nothing", () => {
    const box = { facts: { agentDoor: false, cookieBox: true, name: "Blue Kettle" } };
    expect(cookieWords(one("a.example", "OOOOX--"))).toBe("There was none in front of the page.");
    expect(cookieWords(one("a.example", "OOOOX--", box))).toBe(
      "There was one in front of the page. We left it alone.",
    );
    expect(cookieWords(one("a.example", "OOOOOO?", box))).toBe(
      "There was one in front of the page.",
    );
    expect(cookieWords({ ...one("a.example", "OOOOX--"), cookieBox: null })).toBeNull();
  });

  it("gives a shopper's name without what comes after it", () => {
    expect(agentName("ExampleBot/1.0 (+https://bot.example/about)")).toBe("ExampleBot");
    expect(agentName("PlainBot")).toBe("PlainBot");
  });

  it("captions the results the page opens with", () => {
    expect(picksCaption(3)).toBe("Or see one of these three results.");
    expect(picksCaption(1)).toBe("Or see this result.");
  });
});
