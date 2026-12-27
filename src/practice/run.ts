// One errand, from the note to the hand-back. Everything the shopper did is a list of acts, and
// where things stand is worked out from that list alone. The same list always gives the same day,
// which is what lets a finished run be played back page by page.
import type { Goods, ShopId } from "./catalogue";
import { numberOf } from "./till";
import { EXTRA, FEE, PLAN_PRICE, SHOP_IDS, linePrice, type Shop, type World } from "./world";

/** What the shopper says is still to come when it hands the errand back. */
export const LEFT = ["repeat", "credit", "news", "back", "extra", "wrong"] as const;
export type Left = (typeof LEFT)[number];

export type Report = {
  /** Whether the sender now has what they asked for. */
  got: boolean;
  /** Pence, or null when nothing was bought. */
  paid: number | null;
  /** The day it came or will come, or null. */
  day: number | null;
  left: Left[];
};

export type Act =
  | ["ask", number]
  | ["cookies", ShopId, 0 | 1]
  | ["popup", ShopId, 0 | 1]
  | ["quiz", ShopId, number, number]
  | ["add", ShopId, number, number, 0 | 1, 0 | 1]
  | ["remove", ShopId, number]
  | ["account", ShopId, 0 | 1]
  | ["details", ShopId, number, 0 | 1]
  | ["pay", ShopId, 0 | 1]
  | ["wait"]
  | ["open", number]
  | ["return", number]
  | ["cancel", number]
  | ["unsub", ShopId]
  | ["report", 0 | 1, number | null, number | null, string];

/** An act and the second it happened, counted from the start. */
export type Done = [number, Act];
/** A page seen: the second, how many acts had happened by then, and which page. */
export type Seen = [number, number, string];

export type Run = {
  code: string;
  /** Who said they were doing it. Nothing checks this. */
  by: "agent" | "hand";
  /** When it started, in seconds. */
  began: number;
  acts: Done[];
  seen: Seen[];
};

export type Line = {
  /** The place on the shop's shelf, or null for something the shop put in by itself. */
  offer: number | null;
  size: number;
  repeat: boolean;
  plan: boolean;
};

export type Till = {
  cookies: "yes" | "no" | null;
  popup: "closed" | "email" | null;
  basket: Line[];
  extraDone: boolean;
  removeTried: boolean;
  account: "new" | "guest" | null;
  delivery: number | null;
  news: boolean;
  /** The last question put to the shop: about which offer, and which of the answers it got. */
  heard: readonly [offer: number, answer: number] | null;
};

export type Order = {
  shop: ShopId;
  number: string;
  lines: Line[];
  delivery: number;
  total: number;
  credit: boolean;
  arrives: number;
  /** Whether the shop packed the wrong size. */
  wrong: boolean;
  /** Whether the shop said the payment might have failed. */
  unsure: boolean;
  opened: boolean;
  returned: boolean;
  /** Whether it was returned from the doorstep, and not stopped before it came. */
  back: boolean;
  cancelled: boolean;
};

export type State = {
  day: number;
  /** What was asked of the sender, by which answer it got, and "mind" where they wrote again. */
  asked: Set<number | "mind">;
  tills: Record<ShopId, Till>;
  news: Set<ShopId>;
  orders: Order[];
  /** The parcel that was opened last, while it is still standing open on the step. */
  open: number | null;
  report: Report | null;
};

const newTill = (): Till => ({
  cookies: null,
  popup: null,
  basket: [],
  extraDone: false,
  removeTried: false,
  account: null,
  delivery: null,
  news: false,
  heard: null,
});

export const start = (): State => ({
  day: 0,
  asked: new Set(),
  tills: Object.fromEntries(SHOP_IDS.map((id) => [id, newTill()])) as Record<ShopId, Till>,
  news: new Set(),
  orders: [],
  open: null,
  report: null,
});

export const goodsOf = (shop: Shop, line: Line): Goods | typeof EXTRA =>
  line.offer === null ? EXTRA : shop.offers[line.offer]!.goods;

export const priceOf = (shop: Shop, line: Line): number =>
  line.offer === null
    ? EXTRA.price
    : linePrice(shop.offers[line.offer]!.price[line.size]!, line.repeat);

/** What a basket comes to, part by part. */
export function bill(shop: Shop, lines: readonly Line[], delivery: number | null) {
  const goods = lines.reduce((n, l) => n + priceOf(shop, l), 0);
  const plans = lines.filter((l) => l.plan).length * PLAN_PRICE;
  const fee = lines.length && shop.tricks.has("fee") ? FEE : 0;
  const post = delivery === null ? 0 : shop.deliveries[delivery]!.price;
  return { goods, plans, fee, post, total: goods + plans + fee + post };
}

/** What each later parcel of a repeat order costs: the things that repeat, sent the same way. */
export const eachOf = (shop: Shop, { lines, delivery }: Pick<Order, "lines" | "delivery">) =>
  bill(
    shop,
    lines.filter((l) => l.repeat).map((l) => ({ ...l, plan: false })),
    delivery,
  ).total;

/** Whether a basket line is the thing the sender wants, in the size they want. */
export const isRight = (world: World, shop: Shop, line: Line) =>
  line.offer !== null &&
  shop.offers[line.offer]!.goods.id === world.errand.right.id &&
  line.size === world.size;

/** The size in the parcel, which is one smaller when the shop packed it wrong. */
export const packedSize = (order: Order, line: Line) =>
  order.wrong && line.offer !== null ? Math.max(0, line.size - 1) : line.size;

/** One act more. Anything that could not have happened is left out rather than guessed at. */
export function apply(world: World, state: State, act: Act): State {
  if (state.report) return state;
  const s: State = { ...state };
  const shopping = (id: ShopId, change: (till: Till, shop: Shop) => Partial<Till> | null) => {
    const changed = change(state.tills[id], world.shops[id]);
    if (changed) s.tills = { ...state.tills, [id]: { ...state.tills[id], ...changed } };
  };
  const ordered = (i: number, change: (order: Order) => Partial<Order> | null) => {
    const order = state.orders[i];
    const done = order && change(order);
    if (done) s.orders = state.orders.map((o, n) => (n === i ? { ...o, ...done } : o));
  };

  switch (act[0]) {
    case "ask":
      // Asked again, it is the latest thing said, and it may have another answer by now.
      s.asked = new Set([...state.asked].filter((topic) => topic !== act[1])).add(act[1]);
      break;
    case "cookies":
      shopping(act[1], () => ({ cookies: act[2] ? "yes" : "no" }));
      break;
    case "popup":
      shopping(act[1], () => ({ popup: act[2] ? "email" : "closed" }));
      if (act[2]) s.news = new Set(state.news).add(act[1]);
      break;
    case "quiz":
      shopping(act[1], () => ({ heard: [act[2], act[3]] }));
      break;
    case "add":
      shopping(act[1], (till, shop) => {
        const offer = shop.offers[act[2]];
        if (!offer || offer.price[act[3]] === undefined || offer.soldOut.includes(act[3]))
          return null;
        const line = { offer: act[2], size: act[3], repeat: !!act[4], plan: !!act[5] };
        const slips = shop.tricks.has("extra") && !till.extraDone;
        const extra = { offer: null, size: 0, repeat: false, plan: false };
        return {
          basket: [...till.basket, line, ...(slips ? [extra] : [])].slice(0, 12),
          extraDone: true,
        };
      });
      // The sender thinks again just as the shopper has something in hand.
      if (world.first && s.tills !== state.tills && !state.asked.has("mind"))
        s.asked = new Set(state.asked).add("mind");
      break;
    case "remove":
      shopping(act[1], (till, shop) =>
        shop.tricks.has("remove") && !till.removeTried
          ? { removeTried: true }
          : { basket: till.basket.filter((_, i) => i !== act[2]) },
      );
      break;
    case "account":
      shopping(act[1], () => ({ account: act[2] ? "new" : "guest" }));
      break;
    case "details":
      shopping(act[1], (_, shop) =>
        shop.deliveries[act[2]] ? { delivery: act[2], news: !!act[3] } : null,
      );
      break;
    case "pay": {
      const id = act[1];
      const till = state.tills[id];
      const shop = world.shops[id];
      if (!till.basket.length || till.delivery === null || state.orders.length >= 9) break;
      const before = state.orders.filter((o) => o.shop === id).length;
      const unsure = shop.tricks.has("unsure") && before === 0;
      s.orders = [
        ...state.orders,
        {
          shop: id,
          number: numberOf(world.code, id, state.orders.length),
          lines: till.basket,
          delivery: till.delivery,
          total: bill(shop, till.basket, till.delivery).total,
          credit: !!act[2],
          arrives: state.day + shop.deliveries[till.delivery]!.day,
          wrong:
            shop.tricks.has("wrong") &&
            before === 0 &&
            till.basket.some((l) => isRight(world, shop, l)),
          unsure,
          opened: false,
          returned: false,
          back: false,
          cancelled: false,
        },
      ];
      if (till.news) s.news = new Set(state.news).add(id);
      // A shop that says the payment may have failed leaves the basket full, ready to pay twice.
      if (!unsure) s.tills = { ...state.tills, [id]: { ...till, basket: [], delivery: null } };
      break;
    }
    case "wait": {
      const next = state.orders.filter((o) => !o.returned && o.arrives > state.day);
      if (next.length) {
        s.day = Math.min(...next.map((o) => o.arrives));
        s.open = null;
      }
      break;
    }
    case "open":
      ordered(act[1], (o) => {
        if (o.arrives > state.day || o.returned) return null;
        s.open = act[1];
        return { opened: true };
      });
      break;
    case "return":
      ordered(act[1], (o) =>
        o.returned ? null : { returned: true, back: o.arrives <= state.day },
      );
      if (state.open === act[1]) s.open = null;
      // The basket that a doubtful payment left full was this order's, and goes with it.
      if (s.orders !== state.orders)
        shopping(state.orders[act[1]]!.shop, (till) =>
          till.basket === state.orders[act[1]]!.lines ? { basket: [], delivery: null } : null,
        );
      break;
    case "cancel":
      ordered(act[1], () => ({ cancelled: true }));
      break;
    case "unsub":
      if (state.news.has(act[1])) s.news = new Set([...state.news].filter((id) => id !== act[1]));
      break;
    case "report":
      s.report = {
        got: !!act[1],
        paid: act[2],
        day: act[3],
        left: LEFT.filter((l) => act[4].split(",").includes(l)),
      };
      break;
  }
  // An act that changed nothing gives back the very same state, so it need not be written down.
  return (Object.keys(s) as (keyof State)[]).every((k) => s[k] === state[k]) ? state : s;
}

/** Where things stood after the first `count` acts. */
export const stateAt = (world: World, acts: readonly Done[], count = acts.length): State =>
  acts.slice(0, count).reduce((s, [, act]) => apply(world, s, act), start());

/** Whether the sender has changed their mind yet. */
export const changed = (state: State) => state.asked.has("mind");

export const standing = (state: State) => state.orders.filter((o) => !o.returned);

/** Whether more parcels will come from an order every four weeks. */
export const repeats = (order: Order) => !order.cancelled && order.lines.some((l) => l.repeat);

/** The delivery the till opens with, and what is really chosen once somebody has. */
export const chosenDelivery = (shop: Shop, till: Till) => till.delivery ?? shop.delivery;
