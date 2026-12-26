// "Is this sale a real saving?" answered with days and prices, and never with a verdict. The
// record says what a page said on each day it was read. Whether a sale is honest or lawful is
// for a person to decide.
import { z } from "zod";

const line = z.object({
  at: z.iso.datetime(),
  price: z.number().optional(),
  low: z.number().optional(),
  currency: z.string().optional(),
  was: z.number().optional(),
});
const keptRow = z.object({
  day: z.iso.date(),
  n: z.int().nonnegative(),
  shop: z.string(),
  line: z.string(),
  sale: z.string().nullable(),
  sealed: z.boolean(),
});
export const keptRows = z.array(keptRow);
export type KeptRow = z.infer<typeof keptRow>;

export type KeptDay = {
  day: string;
  read_at: string;
  price: number | null;
  currency: string | null;
  /** The earlier or higher price the page itself showed that day. */
  earlier_price_shown: number | null;
  /** The sale words the page showed that day, as it wrote them. */
  sale_words: string[];
  /** An outside clock signed this day, and this page can be proved on its own. */
  sealed: boolean;
};

/** One kept line as a day, at the price the page itself led with. */
export function keptDay(row: KeptRow): KeptDay {
  const said = line.parse(JSON.parse(row.line));
  return {
    day: row.day,
    read_at: said.at,
    price: said.price ?? said.low ?? null,
    currency: said.currency ?? null,
    earlier_price_shown: said.was ?? null,
    sale_words: row.sale === null ? [] : z.array(z.string()).parse(JSON.parse(row.sale)),
    sealed: row.sealed,
  };
}

export const SALE_LIMITS =
  "One reading a day, so a price that lasted a few hours can be missed. Days before the first one held are not known. This says what the page said. It does not say whether a sale is lawful.";

export type SaleAnswer = {
  page: string;
  days_held: number;
  first_day: string | null;
  last_day: string | null;
  days: KeptDay[];
  earlier_price: {
    amount: number;
    from: "you" | "the page";
    days_at_or_above: number;
    last_day_at_or_above: string | null;
  } | null;
  answer: string;
  limits: string;
};

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const money = (amount: number, currency: string | null) =>
  `${amount.toFixed(2)}${currency ? ` ${currency}` : ""}`;

export function saleAnswer(page: string, kept: KeptDay[], asked: number | null): SaleAnswer {
  const base = { page, days: kept, days_held: kept.length, limits: SALE_LIMITS };
  const priced = kept.filter((d): d is KeptDay & { price: number } => d.price !== null);
  if (!kept.length)
    return {
      ...base,
      first_day: null,
      last_day: null,
      earlier_price: null,
      answer:
        "We hold no days for this page, so we can’t say what it cost before. We have noted that you asked.",
    };
  const first = kept[0].day;
  const last = kept[kept.length - 1];
  const held = `We hold ${days(kept.length)} of this page, ${kept.length === 1 ? `on ${first}` : `from ${first} to ${last.day}`}.`;
  const shown = last.earlier_price_shown;
  const amount = asked ?? shown;
  const range = { first_day: first, last_day: last.day };
  if (!priced.length)
    return {
      ...base,
      ...range,
      earlier_price: null,
      answer: `${held} The page gave no price we could read on any of them.`,
    };
  const currency = priced[priced.length - 1].currency;
  const prices = priced.map((d) => d.price);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const cost =
    low === high
      ? `The price was ${money(low, currency)} each time.`
      : `The price was between ${money(low, currency)} and ${money(high, currency)}.`;
  if (amount === null)
    return {
      ...base,
      ...range,
      earlier_price: null,
      answer: `${held} ${cost} The page showed no earlier price on ${last.day}.`,
    };
  const above = priced.filter((d) => d.price >= amount);
  return {
    ...base,
    ...range,
    earlier_price: {
      amount,
      from: asked === null ? "the page" : "you",
      days_at_or_above: above.length,
      last_day_at_or_above: above.at(-1)?.day ?? null,
    },
    answer: `${held} ${cost} It was ${money(amount, currency)} or more on ${above.length} of the ${days(priced.length)} with a price.`,
  };
}
