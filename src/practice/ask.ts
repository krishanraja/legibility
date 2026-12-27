// A shop answers a question about one thing on its shelf. It looks the answer up on its own page,
// so it can never say what the page does not, and when nothing there fits it says it does not know.
// The question itself is read once and dropped. Only which answer it got is written down.
import { DAYS, type ShopId } from "./catalogue";
import { TILL } from "./till";
import { money, type Offer, type Shop } from "./world";

/** Answers that are not one of the thing's own facts, which are numbered from nought. */
const [DELIVERY, RETURNS, SIZES, PRICE, UNKNOWN] = [20, 21, 22, 23, 99] as const;

/** Other words people use for a fact, by its name on the page. */
const ABOUT: Record<string, RegExp> = {
  Hobs: /\b(hobs?|induction|cookers?|stoves?|gas|electric|ceramic|glass)\b/,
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

/** Which answer a question gets. */
export function answerTo(question: string, { goods }: Offer): number {
  const q = question.toLowerCase();
  const fact = goods.facts.findIndex(([k]) => ABOUT[k]?.test(q));
  if (fact >= 0) return fact;
  if (/\b(deliver\w*|arrive\w*|when|post\w*|courier|by \w+day)\b/.test(q)) return DELIVERY;
  if (/\b(return\w*|refund\w*|send it back|cancel\w*|money back|swap)\b/.test(q)) return RETURNS;
  if (
    /\b(sizes?|big|large|small|tall|wide|weigh\w*|litres?|cm|ml|stock|left)\b/.test(q) &&
    goods.sizes.length
  )
    return SIZES;
  if (/\b(price|prices|costs?|much|cheaper|discount)\b/.test(q)) return PRICE;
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
