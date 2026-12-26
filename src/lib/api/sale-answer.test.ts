import { describe, expect, it } from "vitest";
import { keptDay, saleAnswer, type KeptRow } from "./sale-answer";

const page = "https://shop.example/lamp";
const row = (day: number, said: object, sale: string[] | null = null): KeptRow => ({
  day: `2027-01-0${day}`,
  n: 0,
  shop: "shop.example",
  line: JSON.stringify({ at: `2027-01-0${day}T05:30:00Z`, status: 200, ...said }),
  sale: sale && JSON.stringify(sale),
  sealed: day > 1,
});
const pound = (price: number, more: object = {}) => ({ price, currency: "GBP", ...more });
const ask = (rows: KeptRow[], asked: number | null = null) =>
  saleAnswer(page, rows.map(keptDay), asked);

describe("the sale answer", () => {
  it("counts the days at or above the earlier price the page shows, and passes no verdict", () => {
    const answer = ask([
      row(1, pound(80)),
      row(2, pound(60)),
      row(3, pound(60, { was: 80 }), ["was £80", "ends tonight"]),
    ]);
    expect(answer).toMatchObject({
      days_held: 3,
      first_day: "2027-01-01",
      last_day: "2027-01-03",
      earlier_price: {
        amount: 80,
        from: "the page",
        days_at_or_above: 1,
        last_day_at_or_above: "2027-01-01",
      },
    });
    expect(answer.answer).toBe(
      "We hold 3 days of this page, from 2027-01-01 to 2027-01-03. The price was between 60.00 GBP and 80.00 GBP. It was 80.00 GBP or more on 1 of the 3 days with a price.",
    );
    expect(answer.days[2]).toEqual({
      day: "2027-01-03",
      read_at: "2027-01-03T05:30:00Z",
      price: 60,
      currency: "GBP",
      earlier_price_shown: 80,
      sale_words: ["was £80", "ends tonight"],
      sealed: true,
    });
    expect(`${answer.answer} ${answer.limits}`).not.toMatch(
      /fake|false|mislead|genuine|real saving/i,
    );
  });

  it("uses the earlier price the caller gives", () => {
    const answer = ask([row(1, { low: 60 })], 70);
    expect(answer.earlier_price).toEqual({
      amount: 70,
      from: "you",
      days_at_or_above: 0,
      last_day_at_or_above: null,
    });
    expect(answer.answer).toBe(
      "We hold 1 day of this page, on 2027-01-01. The price was 60.00 each time. It was 70.00 or more on 0 of the 1 day with a price.",
    );
  });

  it("says plainly what it does not know", () => {
    expect(ask([])).toMatchObject({ days_held: 0, first_day: null, earlier_price: null });
    expect(ask([]).answer).toContain("We hold no days for this page");
    expect(ask([row(1, {})], 80).answer).toContain("gave no price we could read");
    expect(ask([row(1, pound(60))])).toMatchObject({ earlier_price: null });
    expect(ask([row(1, pound(60))]).answer).toContain("showed no earlier price on 2027-01-01");
  });
});
