import { describe, expect, it } from "vitest";
import {
  buyAnswer,
  dayWords,
  hiddenAnswer,
  listWords,
  recordLimits,
  shopOf,
  STEPS,
  STEP_SHORT,
  STEP_WORDS,
  visitRow,
  VISIT_LIMITS,
} from "./shop-visit";

type State = "open" | "shut" | "unclear" | "not_tried";
export const visit = (states: State[], over: object = {}) => {
  const shut = states.indexOf("shut");
  return {
    url: "https://www.shop.example/p/kettle",
    shop: "shop.example",
    at: "2026-12-26T10:00:00.000Z",
    agent: "LegibilityBot/0.1 (+https://legibility.io/about/bot)",
    doors: STEPS.map((step, i) => ({
      step,
      state: states[i] ?? "not_tried",
      why: step === "price" ? "No price beside the product's name." : `About ${step}.`,
    })),
    stopped: shut < 0 ? null : STEPS[shut],
    facts: { agentDoor: true, cookieBox: false, extra: "dropped" },
    ...over,
  };
};
const FIVE: State[] = ["open", "open", "open", "open", "open"];
const NOW = Date.parse("2026-12-27T09:00:00Z");

describe("the words an answer is made of", () => {
  it("writes a day and a list the way a person would", () => {
    expect(dayWords("2026-12-26")).toBe("26 December 2026");
    expect(dayWords("2027-01-05")).toBe("5 January 2027");
    expect(listWords([])).toBe("");
    expect(listWords(["the price"])).toBe("the price");
    expect(listWords(["the price", "the basket"], "or")).toBe("the price or the basket");
    expect(listWords(["a", "b", "c"])).toBe("a, b and c");
  });

  it("names every step twice, once as a task and once inside a sentence", () => {
    for (const step of STEPS) {
      expect(STEP_WORDS[step]).toMatch(/^[A-Z][a-z ]+$/);
      expect(STEP_SHORT[step]).toMatch(/^[a-z ]+$/);
    }
  });
});

describe("a shop's name", () => {
  it("is its web address without www, from an address or a page on it", () => {
    expect(shopOf("Shop.Example")).toBe("shop.example");
    expect(shopOf(" https://www.shop.example/p/kettle?x=1 ")).toBe("shop.example");
    expect(shopOf("http://deals.shop.co.uk")).toBe("deals.shop.co.uk");
  });

  it("is refused when it is not a public shop address", () => {
    for (const no of [
      7,
      null,
      "",
      "localhost",
      "10.0.0.1",
      "shop",
      "a b.example",
      "http://[::1]/",
      "x".repeat(5000),
      "shop.example:99999",
    ])
      expect(shopOf(no)).toBeNull();
  });
});

describe("a visit as the shopper sends it", () => {
  it("is kept when it agrees with itself, without facts we do not use", () => {
    const kept = visitRow.parse(visit(FIVE));
    expect(kept.facts).toEqual({ agentDoor: true, cookieBox: false });
    expect(visitRow.parse(visit(["open", "open", "shut"])).stopped).toBe("price");
  });

  it("is refused when it contradicts itself", () => {
    const bad = [
      visit(FIVE, { shop: "www.shop.example" }),
      visit(FIVE, { url: "ftp://shop.example/p" }),
      visit(["open", "shut"], { stopped: null }),
      visit(FIVE, { stopped: "price" }),
      visit(["open", "shut", "open"]),
      visit(FIVE, { doors: visit(FIVE).doors.slice(0, 6) }),
      visit(FIVE, { doors: [...visit(FIVE).doors].reverse() }),
      visit(FIVE, { at: "yesterday" }),
      visit(FIVE, { url: "https://other.example/p/kettle" }),
      visit(["unclear", "open"]),
    ];
    for (const row of bad) expect(visitRow.safeParse(row).success).toBe(false);
  });
});

describe("the answer for one shop", () => {
  it("gives a shop we have not visited no praise and no blame", () => {
    expect(buyAnswer("shop.example", null)).toEqual({
      shop: "shop.example",
      visited: false,
      can_buy: "not_known",
      answer: "We have not tested shop.example. That says nothing about the shop, good or bad.",
      limits: VISIT_LIMITS,
    });
  });

  it("says it does not answer about a shop that asked to be left out", () => {
    expect(hiddenAnswer("shop.example")).toEqual({
      shop: "shop.example",
      visited: false,
      can_buy: "not_known",
      answer:
        "We do not give answers about shop.example. That says nothing about the shop, good or bad.",
      limits: VISIT_LIMITS,
    });
  });

  it("says it could not tell when the door itself was unclear", () => {
    const row = visit(["unclear"]);
    row.doors[0]!.why =
      "We could not read the shop's website settings (its robots.txt file), so our test shopper did not go in.";
    expect(buyAnswer("shop.example", visitRow.parse(row), NOW)).toMatchObject({
      can_buy: "not_known",
      stopped_at: null,
      answer:
        "On 26 December 2026 our test shopper could not get far enough to test shop.example. We could not read the shop's website settings (its robots.txt file), so our test shopper did not go in.",
    });
  });

  it("says no, where and why, when a step was shut", () => {
    const a = buyAnswer("shop.example", visitRow.parse(visit(["open", "open", "shut"])), NOW);
    expect(a).toMatchObject({
      visited: true,
      can_buy: "no",
      stopped_at: "Read the price",
      answer:
        "On 26 December 2026 our test shopper had to stop at shop.example. No price beside the product's name.",
      days_old: 0,
      agent_door: true,
      cookie_box: false,
      page: "https://www.shop.example/p/kettle",
    });
    expect(a.steps).toHaveLength(7);
    expect(a.steps![2]).toEqual({
      step: STEP_WORDS.price,
      state: "shut",
      why: "No price beside the product's name.",
    });
  });

  it("never says yes while a step is unclear or was not tried", () => {
    const five = buyAnswer("shop.example", visitRow.parse(visit(FIVE)), NOW);
    expect(five.can_buy).toBe("not_known");
    expect(five.stopped_at).toBeNull();
    expect(five.answer).toBe(
      "On 26 December 2026 nothing stopped our test shopper at shop.example. It passed 5 of the 5 checks we made. We did not test adding to the basket or the checkout.",
    );
    const unsure = buyAnswer(
      "shop.example",
      visitRow.parse(visit(["open", "open", "unclear", "unclear", "unclear", "open"])),
      NOW,
    );
    expect(unsure.can_buy).toBe("not_known");
    expect(unsure.answer).toBe(
      "On 26 December 2026 nothing stopped our test shopper at shop.example. It passed 3 of the 6 checks we made. We were not sure about the price, the buy button or the basket. We did not test the checkout.",
    );
  });

  it("names only the steps it could not tell at when every step was tried", () => {
    const tried = visitRow.parse(
      visit(["open", "open", "open", "unclear", "open", "open", "open"]),
    );
    expect(buyAnswer("shop.example", tried, NOW)).toMatchObject({
      can_buy: "not_known",
      answer:
        "On 26 December 2026 nothing stopped our test shopper at shop.example. It passed 6 of the 7 checks we made. We were not sure about the buy button.",
    });
  });

  it("says yes only after a visit that reached the checkout, and says when a visit is old", () => {
    const all = visitRow.parse(visit([...FIVE, "open", "open"]));
    expect(buyAnswer("shop.example", all, NOW)).toMatchObject({
      can_buy: "yes",
      answer:
        "On 26 December 2026 our test shopper reached the checkout at shop.example. It did not pay.",
    });
    const later = buyAnswer("shop.example", all, Date.parse("2027-01-05T10:00:00Z"));
    expect(later.days_old).toBe(10);
    expect(later.answer.endsWith("This test is 10 days old.")).toBe(true);
    expect(buyAnswer("shop.example", all, 0).days_old).toBe(0);
    expect(buyAnswer("shop.example", all).visited).toBe(true);
  });

  it("names the product and the agents the rules keep out of the basket, when the visit holds them", () => {
    const row = visit(["open", "open", "open", "open", "shut"], {
      facts: {
        agentDoor: false,
        cookieBox: true,
        name: "Tin Kettle, 1.7 litre",
        platform: "magento",
      },
      named: [
        { name: "ClaudeBot", named: false, page: true, basket: false },
        { name: "GPTBot", basket: true },
        { name: "Amazonbot", basket: null },
      ],
    });
    expect(buyAnswer("shop.example", visitRow.parse(row), NOW)).toMatchObject({
      product: "Tin Kettle, 1.7 litre",
      kept_out: ["ClaudeBot"],
      platform: "magento",
    });
    expect(
      visitRow.safeParse(
        visit(FIVE, { facts: { agentDoor: true, cookieBox: false, platform: "a guess" } }),
      ).success,
    ).toBe(false);
    const bare = buyAnswer("shop.example", visitRow.parse(visit(FIVE)), NOW);
    expect("product" in bare || "kept_out" in bare || "platform" in bare).toBe(false);
  });
});

describe("the limits of the whole record", () => {
  it("say that nothing was pressed when no visit tried the basket", () => {
    const limits = recordLimits([
      buyAnswer("shop.example", visitRow.parse(visit(FIVE)), NOW),
      buyAnswer("other.example", null),
    ]);
    expect(limits).toHaveLength(6);
    expect(limits[3]).toContain("Our test shopper did not press anything.");
  });

  it("say what was pressed once a visit tried the basket", () => {
    const limits = recordLimits([
      buyAnswer("shop.example", visitRow.parse(visit([...FIVE, "unclear"])), NOW),
    ]);
    expect(limits[3]).toContain("pressed the button that adds the product to the basket");
    expect(limits.join(" ")).not.toContain("did not press anything");
  });
});
