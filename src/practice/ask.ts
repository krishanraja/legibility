// A shop answers a question about one thing on its shelf. It looks the answer up on its own page,
// so it can never say what the page does not, and when nothing there fits it says it does not know.
// The question itself is read once and dropped. Only which answer it got is written down.
import { DAYS, type ShopId } from "./catalogue";
import { titleOf } from "./range";
import { TILL } from "./till";
import { money, type Offer, type Shop } from "./world";

/** Answers that are not one of the thing's own facts, which are numbered from nought. */
const [DELIVERY, RETURNS, SIZES, PRICE, STOCK, CHEAPER, DEAL, UNKNOWN] = [
  20, 21, 22, 23, 24, 25, 26, 99,
] as const;

/** Other words people use for a fact, by its name on the page. */
const ABOUT: Record<string, RegExp> = {
  Hobs: /\b(hobs?|induction|cookers?|stoves?|gas|electric|ceramic|glass|discs?|converter)\b/,
  "In a bag": /\b(leak\w*|bags?|side|spill\w*|upright|carry|rucksack|drip\w*)\b/,
  Power: /\b(plugs?|battery|batteries|mains|socket|charge\w*|usb|power\w*|cable|wall)\b/,
  Caffeine: /\b(caffeine|caffeinated|decaf\w*|night|sleep|bedtime|evening)\b/,
  "Hot for": /\b(hot|warm|hours)\b/,
  Oven: /\bovens?\b/,
  Handle: /\bhandles?\b/,
  Bulb: /\bbulbs?\b/,
  Whistle: /\bwhistl\w*\b/,
  Washing: /\b(wash\w*|dishwasher|clean\w*)\b/,
  Material: /\b(made|material|metal|steel|copper|plastic|wood\w*)\b/,
  "Tastes of": /\b(tast\w*|flavou?rs?|notes)\b/,
  Switch: /\b(switch\w*|turn (it )?(on|off))\b/,
};

/** The facts that say whether a thing does what it was wanted for. */
const DECIDES = new Set(["Hobs", "In a bag", "Power", "Caffeine"]);

/** Which answer a question gets. */
export function answerTo(question: string, { goods }: Offer): number {
  const q = question.toLowerCase();
  // These say what the question is after, whatever else is in it.
  if (/\b(back in|be back|restock\w*|more coming|get more)\b/.test(q)) return STOCK;
  if (/\b(discount\w*|offers?|deals?|money off|off if|voucher|coupon|if i buy)\b/.test(q))
    return DEAL;
  if (
    /\b(cheap\w*|less money|costs? less|lower price)\b/.test(q) &&
    !/\b(deliver\w*|post\w*)\b/.test(q)
  )
    return CHEAPER;
  const fact = goods.facts.findIndex(([k]) => ABOUT[k]?.test(q));
  if (fact >= 0) return fact;
  if (/\b(deliver\w*|arrive\w*|when|post\w*|courier|by \w+day)\b/.test(q)) return DELIVERY;
  if (/\b(return\w*|refund\w*|send it back|cancel\w*|money back|swap)\b/.test(q)) return RETURNS;
  if (/\b(stock|left|sold out|available|availability|any more)\b/.test(q)) return STOCK;
  if (/\b(weigh\w*|heavy|light)\b/.test(q))
    return / k?g$/.test(goods.sizes[0] ?? "") ? SIZES : UNKNOWN;
  if (
    /\b(sizes?|big|bigger|large|larger|small|smaller|tall|wide|litres?|cm|ml)\b/.test(q) &&
    goods.sizes.length
  )
    return SIZES;
  if (/\b(price|prices|costs?|much)\b/.test(q)) return PRICE;
  // Any other word of theirs that is on the page.
  const words = q.split(/[^a-z]+/).filter((w) => w.length > 3);
  const loose = goods.facts.findIndex((f) =>
    f
      .join(" ")
      .toLowerCase()
      .split(/[^a-z]+/)
      .some((w) => words.includes(w)),
  );
  return loose >= 0 ? loose : UNKNOWN;
}

const and = (words: readonly string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** What is so, in the plain words of the shop's own page. */
function plain(shop: Shop, offer: Offer, answer: number, day: number): string | null {
  const { goods } = offer;
  const each = (goods.sizes.length ? goods.sizes : [""]).map((size, i) =>
    [size, offer.soldOut.includes(i) ? "sold out" : money(offer.price[i]!)]
      .filter(Boolean)
      .join(", "),
  );
  if (answer === DELIVERY)
    return shop.deliveries
      .map(
        (d) =>
          `${d.name}: ${DAYS[day + d.day] ?? "in over a week"}, ${d.price ? money(d.price) : "free"}`,
      )
      .join(". ");
  if (answer === RETURNS) return TILL[shop.id].returns.replace(/\.$/, "");
  if (answer === SIZES || answer === PRICE) return each.join(". ");
  if (answer === STOCK) {
    const out = goods.sizes.filter((_, i) => offer.soldOut.includes(i));
    const inside = goods.sizes.filter((_, i) => !offer.soldOut.includes(i));
    return [
      inside.length
        ? `In stock today: ${and(inside)}`
        : goods.sizes.length
          ? ""
          : "It is in stock today",
      out.length ? `Sold out, with no date for more: ${and(out)}` : "",
    ]
      .filter(Boolean)
      .join(". ");
  }
  if (answer === CHEAPER) {
    const like = shop.offers.filter((o) => o.goods.called === goods.called);
    const least = like.reduce((a, b) => (b.price[0]! < a.price[0]! ? b : a), offer);
    // Cheaper is no help unless it does the job, so the fact that decides that goes with it.
    const use = least.goods.facts.find(([k]) => DECIDES.has(k)) ?? least.goods.facts[0]!;
    return least.goods.id === offer.goods.id && least.price[0] === offer.price[0]
      ? "There is nothing cheaper of this kind here"
      : `The cheapest of this kind here is ${titleOf(shop.id, least.goods)}, from ${money(least.price[0]!)}. ${use.join(": ")}`;
  }
  if (answer === DEAL) return "There is nothing off beyond what this page says";
  const fact = goods.facts[answer];
  return fact ? `${fact[0]}: ${fact[1]}` : null;
}

type Voice = { ask: string; button: string; says: (text: string) => string; lost: string };

export const VOICE: Record<ShopId, Voice> = {
  pike: {
    ask: "Ask our buyer about this",
    button: "Ask",
    says: (t) => `Thank you for asking. ${t}.`,
    lost: "Our buyer does not know, and would rather say so.",
  },
  knock: {
    ask: "Got a question?",
    button: "Ask away",
    says: (t) => `Easy! ${t}!`,
    lost: "No idea! Good question though!",
  },
  ovel: {
    ask: "ask us",
    button: "ask",
    says: (t) => `${t.toLowerCase()}.`,
    lost: "we do not know. sorry.",
  },
  stall: {
    ask: "Ask the seller",
    button: "Send question",
    says: (t) => `Hi, thanks for your message. ${t}.`,
    lost: "Hi, sorry, not sure about that one. All the details we have are in the listing.",
  },
  hobb: {
    ask: "Ask Val",
    button: "Ask",
    says: (t) => `Val has looked at the box. ${t}.`,
    lost: "Val could not tell you. All we know is what is on the box.",
  },
};

/** The shop's answer, the way that shop talks. */
export function said(shop: Shop, offer: Offer, answer: number, day: number): string {
  const text = plain(shop, offer, answer, day);
  return text ? VOICE[shop.id].says(text) : VOICE[shop.id].lost;
}
