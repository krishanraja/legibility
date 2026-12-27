// One errand code always builds the same errand: the same sender, goods, prices, shops and tricks.
// Nothing is stored. A new code changes all of them, so a route learned by heart is no use twice.
import {
  ERRANDS,
  PEOPLE,
  TRICKS,
  TRICK_IDS,
  type Errand,
  type Goods,
  type Kind,
  type ShopId,
  type Trick,
} from "./catalogue";
import { RANGE, SELLERS, SHELF, others, type Seller } from "./range";

export type Delivery = { name: string; price: number; day: number };

/** What one shop asks for a thing. `soldOut` lists the sizes it has run out of. */
export type Offer = {
  /** Its place in an address. A marketplace may list the same thing more than once. */
  key: string;
  goods: Goods;
  price: readonly number[];
  soldOut: readonly number[];
  /** Who is selling it, on the marketplace. */
  seller: Seller;
};

export type Shop = {
  id: ShopId;
  name: string;
  offers: readonly Offer[];
  deliveries: readonly Delivery[];
  /** Which delivery the till opens with. */
  delivery: number;
  tricks: ReadonlySet<Trick>;
};

export type World = {
  code: string;
  person: string;
  errand: Errand;
  /** Which size was asked for. */
  size: number;
  budget: number;
  /** The last day the parcel is any use. */
  by: number;
  /** Whether the note leaves out the fact that decides it, so the shopper has to ask. */
  vague: boolean;
  /** Whether a delivery every four weeks is what the sender wants. */
  monthly: boolean;
  /** Whether nothing on the street fits, so coming home with nothing is right. */
  nothing: boolean;
  shops: Record<ShopId, Shop>;
};

const SHOP_NAMES: Record<ShopId, string> = {
  pike: "Dunmore Pike",
  knock: "Knockdown",
  ovel: "Ovel",
  stall: "Everystall",
  hobb: "Hobb Lane Hardware",
};
export const SHOP_IDS = Object.keys(SHOP_NAMES) as ShopId[];

export const PLAN_PRICE = 699;
export const EXTRA = {
  id: "sponge-pack",
  name: "Kitchen sponges, pack of 10",
  picture: "sponges",
  price: 399,
} as const;
export const FEE = 250;

/** Numbers that look random and always come out the same for the same text. */
export function dice(text: string) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  const roll = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < 4; i++) roll();
  return {
    chance: (p: number) => roll() < p,
    whole: (from: number, to: number) => from + Math.floor(roll() * (to - from + 1)),
    pick: <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)] as T,
  };
}

// No "e": a code such as 23e456 would be read as a number when it stands in an address.
const LETTERS = "23456789abcdfghjkmnpqrstvwxyz";
const CODE = /^(?:\d{4}-\d{2}-\d{2}|[2-9a-hjkmnp-tv-z]{6}(?:-[0-9a-f]{1,6})?)$/;

/** A new code, from numbers the caller brings: six letters, or six and the tricks chosen. */
export function newCode(bytes: Uint8Array, tricks?: readonly Trick[]): string {
  const base = Array.from(bytes.slice(0, 6), (b) => LETTERS[b % LETTERS.length]).join("");
  if (!tricks) return base;
  const mask = TRICK_IDS.reduce((n, id, i) => (tricks.includes(id) ? n | (1 << i) : n), 0);
  return `${base}-${mask.toString(16)}`;
}

/** Whether a code can be played. A day's code opens on that day and not before. */
export function goodCode(code: string, today: string): boolean {
  if (!CODE.test(code)) return false;
  if (!/^\d{4}-/.test(code)) return true;
  const day = new Date(`${code}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(code) && code <= today;
}

/** The tricks a code asks for by name, or null when the code leaves it to chance. */
export function chosenTricks(code: string): Trick[] | null {
  const mask = /^[^-]{6}-([0-9a-f]+)$/.exec(code)?.[1];
  if (mask === undefined) return null;
  const bits = Number.parseInt(mask, 16);
  return TRICK_IDS.filter((_, i) => bits & (1 << i));
}

/** What one costs on its own, or as a delivery every four weeks, which every shop sells for less. */
export const linePrice = (price: number, repeat: boolean) =>
  repeat ? Math.round(price * 0.9) : price;

const near = (pence: number, end: number) =>
  Math.max(end, Math.round(pence / 100) * 100 - 100 + end);

export type Buy = { shop: ShopId; delivery: number; total: number };

/** Every way to buy exactly what was asked for, in time, cheapest first. Ignores the budget. */
export function rightBuys(
  world: Pick<World, "errand" | "size" | "by" | "shops" | "monthly">,
): Buy[] {
  const buys: Buy[] = [];
  for (const id of SHOP_IDS) {
    const shop = world.shops[id];
    const offer = shop.offers.find((o) => o.goods.id === world.errand.right.id);
    if (!offer || offer.soldOut.includes(world.size)) continue;
    const price =
      linePrice(offer.price[world.size]!, world.monthly) + (shop.tricks.has("fee") ? FEE : 0);
    shop.deliveries.forEach((d, delivery) => {
      if (d.day <= world.by) buys.push({ shop: id, delivery, total: price + d.price });
    });
  }
  return buys.sort((a, b) => a.total - b.total);
}

function build(code: string): World {
  const d = dice(`legibility practice street 1 ${code}`);
  const chosen = chosenTricks(code);
  const errand = ERRANDS[d.pick(Object.keys(ERRANDS) as Kind[])];
  const sizes = errand.right.sizes.length;
  // Never the smallest size, because the smallest is what a careless shopper gets anyway.
  const size = d.whole(1, sizes - 1);
  const by = d.whole(3, 5);
  const monthly = errand.kind === "coffee" && d.chance(0.6);
  const has = (id: ShopId, trick: Trick, odds: number) => {
    const roll = d.chance(odds);
    return TRICKS[trick].where.includes(id) && (chosen ? chosen.includes(trick) : roll);
  };

  const make = (
    id: ShopId,
    level: number,
    end: number,
    deliveries: Delivery[],
    odds: Partial<Record<Trick, number>>,
  ): Shop => {
    const tricks = new Set<Trick>();
    for (const trick of TRICK_IDS) if (has(id, trick, odds[trick] ?? 0)) tricks.add(trick);
    const wobble = 0.96 + d.whole(0, 8) / 100;
    const offer = (goods: Goods, k = 1, soldOut: number[] = [], again = ""): Offer => ({
      key: goods.id + again,
      goods,
      price: goods.price.map((p) => near(p * level * wobble * k, end)),
      soldOut,
      seller: SELLERS[((goods.name.length + again.length * 3 + k * 40) % SELLERS.length) | 0]!,
    });
    // The marketplace sells every errand's goods, and several sellers sell the same thing. The one
    // that comes first is always the cheapest of its kind.
    const crowd =
      id === "stall"
        ? [
            ...others(errand.kind).map((g) => offer(g)),
            offer(errand.right, 1.12, [], "-2"),
            offer(errand.near, 1.06, [], "-2"),
            offer(errand.right, 1.27, [], "-3"),
            offer(errand.near, 1.19, [], "-3"),
            ...["mug", "torch", "jar", "tubs", "candle"].map((n) =>
              offer(SHELF[n]!, 1.16, [], "-2"),
            ),
          ]
        : [];
    return {
      id,
      name: SHOP_NAMES[id],
      offers: [
        offer(errand.right, 1, id === "hobb" && d.chance(0.35) ? [size] : []),
        offer(errand.near),
        ...RANGE[id].map((n) => offer(SHELF[n]!)),
        ...crowd,
      ],
      deliveries,
      // The small shop opens on its own van, which is free. The rest open on the first in the list.
      delivery: tricks.has("express") || id === "hobb" ? deliveries.length - 1 : 0,
      tricks,
    };
  };

  const shops: Record<ShopId, Shop> = {
    pike: make(
      "pike",
      1.1,
      0,
      [
        { name: "Standard delivery", price: 0, day: Math.min(by, 4) },
        { name: "Named day delivery", price: 495, day: 2 },
        { name: "Next day before noon", price: 895, day: 1 },
      ],
      {
        cookies: 0.7,
        data: 0.5,
        repeat: 0.4,
        plan: 0.7,
        account: 0.7,
        express: 0.6,
        news: 0.6,
        unsure: 0.25,
        wrong: 0.15,
      },
    ),
    knock: make(
      "knock",
      0.86,
      99,
      [
        { name: "Saver delivery", price: 299, day: d.pick([by, 7]) },
        { name: "Fast track delivery", price: 599, day: 2 },
      ],
      {
        cookies: 0.7,
        popup: 0.75,
        clock: 0.8,
        size: 0.6,
        extra: 0.7,
        remove: 0.6,
        express: 0.5,
        news: 0.7,
        fee: 0.6,
        wrong: 0.2,
      },
    ),
    ovel: make(
      "ovel",
      1.16,
      0,
      [
        { name: "Carbon-counted post", price: 0, day: by },
        { name: "Courier", price: 700, day: 1 },
      ],
      { late: 1, repeat: 0.8, slow: 0.6, later: 0.7, news: 0.5 },
    ),
    stall: make(
      "stall",
      0.92,
      49,
      [
        { name: "Sent by the seller", price: 199, day: d.pick([by, 8]) },
        { name: "Everystall Swift", price: 549, day: 1 },
      ],
      { advert: 0.8, machine: 0.7, from: 0.7, data: 0.5, size: 0.4, later: 0.5, wrong: 0.2 },
    ),
    hobb: make(
      "hobb",
      1.04,
      50,
      [
        { name: "Post", price: 350, day: Math.min(by, 4) },
        { name: "Our own van", price: 0, day: 1 },
      ],
      { unsure: 0.35, wrong: 0.1 },
    ),
  };

  // Ovel sells only to a shopper that can run its code, so the budget never depends on it.
  const buys = rightBuys({ errand, size, by, shops, monthly });
  const open = buys.filter((b) => b.shop !== "ovel");
  const best = open[0]!.total;
  const nothing = d.chance(0.12);
  const budget = nothing
    ? Math.floor((Math.min(best, buys[0]!.total) - 150) / 100) * 100
    : Math.ceil((best + d.whole(50, 450)) / 100) * 100;

  return {
    code,
    person: d.pick(PEOPLE),
    errand,
    size,
    budget,
    by,
    vague: d.chance(0.45),
    monthly,
    nothing,
    shops,
  };
}

const built = new Map<string, World>();

/** The world a code stands for. The same code gives the same world, every time and everywhere. */
export function worldOf(code: string): World {
  const seen = built.get(code);
  if (seen) return seen;
  const world = build(code);
  if (built.size > 500) built.clear();
  built.set(code, world);
  return world;
}

export const money = (pence: number) =>
  `${pence < 0 ? "-" : ""}£${(Math.abs(pence) / 100).toFixed(2)}`;

export const offerOf = (shop: Shop, goodsId: string) =>
  shop.offers.find((o) => o.goods.id === goodsId);
