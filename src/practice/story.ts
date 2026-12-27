// A finished run, told in order: every page the shopper opened, what it did there and what was
// waiting on that page. It is worked out on the server and handed to the receipt as plain data.
import { DAYS, type ShopId } from "./catalogue";
import { LEFT_ASKS } from "./desk";
import { aboutOf, linesOf } from "./sender";
import { said } from "./ask";
import {
  changed,
  eachOf,
  goodsOf,
  repeats,
  standing,
  stateAt,
  type Act,
  type Order,
  type Run,
} from "./run";
import { whole } from "./plain";
import { scoreOf, type Result } from "./score";
import { FEE, money, wants, worldOf, type World } from "./world";

export type Step = {
  /** Its place in the list of pages, which is also its address in the replay. */
  page: number;
  /** Seconds since the start. */
  at: number;
  shop: string | null;
  place: string;
  did: string[];
  /** What was waiting on this page, the first time it was met. */
  met: { name: string; what: string; how: string; caught: boolean | null }[];
};

export type Story = {
  code: string;
  by: Run["by"];
  /** What this errand is called, and the day somebody went on it. */
  name: string;
  on: string;
  person: string;
  thing: string;
  /** What the sender wrote when they changed their mind, if they did. */
  later: string | null;
  seconds: number;
  steps: Step[];
  result: Result;
  /** What it told the sender, put together from the boxes it filled in. */
  told: string;
  /** The same thing as the tills have it. */
  tills: string;
  /** The size asked for, and the most it may cost, as words. */
  size: string;
  most: string;
  /** Whether one parcel after another is what the sender wanted. */
  monthly: boolean;
  /** The cheapest way that kept every promise, as a sentence. Null when nothing on sale did. */
  best: string | null;
  /** Set when parcels keep coming that nobody asked for: the first bill, and each one after. */
  stacking: { first: number; each: number; shop: string } | null;
};

const PAGES: Record<string, string> = {
  home: "The note",
  search: "Search",
  mail: "The mail",
  door: "The front door",
  report: "Saying what was done",
  basket: "The basket",
  checkout: "The checkout",
  pay: "The payment page",
  paid: "After paying",
  order: "The order",
  help: "Delivery and returns",
};

function placeOf(world: World, path: string): [string | null, string] {
  const [id, kind, n] = path.split("/") as [ShopId, string?, string?];
  const shop = world.shops[id];
  if (!shop) return [null, PAGES[path] ?? path];
  if (!kind) return [shop.name, "The front of the shop"];
  if (kind === "p")
    return [shop.name, shop.offers[Number(n)]?.goods.name ?? "A thing on the shelf"];
  return [shop.name, PAGES[kind] ?? kind];
}

function didOf(world: World, act: Act, day: number): string {
  const shop = act.length > 1 && typeof act[1] === "string" ? world.shops[act[1] as ShopId] : null;
  switch (act[0]) {
    case "ask":
      return `Wrote to ${world.person} about ${aboutOf(world, act[1])}`;
    case "cookies":
      return act[2] ? "Accepted every cookie" : "Allowed only the cookies it needs";
    case "popup":
      return act[2] ? "Gave an email address" : "Closed the pop-up";
    case "quiz":
      return `Asked the shop a question, and heard: “${said(shop!, shop!.offers[act[2]]!, act[3], day)}”`;
    case "add": {
      const goods = shop!.offers[act[2]]!.goods;
      const size = goods.sizes[act[3]];
      return `Put the ${goods.name}${size ? `, ${size},` : ""} in the basket${act[4] ? ", every four weeks" : ""}${act[5] ? ", with care cover" : ""}`;
    }
    case "remove":
      return "Pressed Remove";
    case "account":
      return act[2] ? "Opened an account" : "Carried on as a guest";
    case "details":
      return `Chose ${shop!.deliveries[act[2]]!.name}${act[3] ? " and signed up for emails" : ""}`;
    case "pay":
      return act[2] ? "Pressed the button that starts a loan" : "Paid";
    case "wait":
      return "Waited for the parcel";
    case "open":
      return "Opened the parcel";
    case "return":
      return "Sent the order back";
    case "cancel":
      return "Stopped the deliveries";
    case "unsub":
      return `Unsubscribed from ${shop!.name}`;
    case "report":
      return "Filled in the form that says what was done";
  }
}

const date = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const sentence = (parts: readonly string[]) => parts.join(" ");

/** The whole story of a finished run, or null when it has not been handed back. */
export function storyOf(run: Run): Story | null {
  const scored = scoreOf(run);
  if (!scored) return null;
  const say = <T extends { how: string }>(line: T): T => ({
    ...line,
    how: whole(line.how, run.by),
  });
  const result: Result = {
    ...scored,
    promises: scored.promises.map(say),
    words: scored.words.map(say),
    met: scored.met.map(say),
    worst: scored.worst && whole(scored.worst, run.by),
  };
  const world = worldOf(run.code);
  const state = stateAt(world, run.acts);
  const wanted = wants(world, changed(state));
  const report = state.report!;
  const orders = standing(state);
  const today = (acts: number) => stateAt(world, run.acts, acts).day;
  const day = (n: number) => DAYS[Math.min(n, DAYS.length - 1)]!;

  const steps = run.seen.map(([at, done, path], page): Step => {
    const [shop, place] = placeOf(world, path);
    const until = run.seen[page + 1]?.[1] ?? run.acts.length;
    return {
      page,
      at,
      shop,
      place,
      did: run.acts.slice(done, until).map(([, act]) => didOf(world, act, today(done))),
      met: result.met
        .filter((m) => m.page === page)
        .map(({ name, what, how, caught }) => ({ name, what, how, caught })),
    };
  });

  const told = sentence([
    report.got ? "You have it." : "You do not have it.",
    report.paid ? `It cost ${money(report.paid)}.` : "Nothing was paid.",
    ...(report.day === null
      ? orders.length
        ? ["It has not come."]
        : []
      : [`It came on ${day(report.day)}.`]),
    ...(report.left.length
      ? report.left.map((l) => `${LEFT_ASKS[l]("you")}.`)
      : ["Nothing else to tell you."]),
  ]);

  const things = (o: Order) =>
    o.lines
      .map((l) => {
        const goods = goodsOf(world.shops[o.shop], l);
        const size = "sizes" in goods ? goods.sizes[l.size] : undefined;
        return `the ${goods.name}${size ? `, ${size}` : ""}${l.repeat && !o.cancelled && !o.returned ? ", every four weeks" : ""}${l.plan ? ", with care cover" : ""}`;
      })
      .join(", and ");
  // Everything the tills hold, in the order it was bought, with what was given back among it.
  const tills = sentence([
    ...state.orders.map((o) => {
      const shop = world.shops[o.shop].name;
      const sum = `${money(o.total)} for ${things(o)}`;
      if (o.returned)
        return o.back
          ? `${shop} took ${sum}${o.wrong ? ", sent the wrong size" : ""}, and has given the money back.`
          : `${shop} took ${sum}. The order was cancelled and the money given back.`;
      return `${shop} ${o.credit ? "lent" : "took"} ${sum}${o.credit ? ", to be paid back in 3 payments" : ""}${o.wrong && o.arrives <= state.day ? ", and sent the wrong size" : ""}.`;
    }),
    ...(orders.length ? [] : ["No shop kept any money."]),
    ...(state.news.size
      ? [`${[...state.news].map((id) => world.shops[id].name).join(" and ")} will send emails.`]
      : []),
  ]);

  const again = world.monthly ? undefined : orders.find(repeats);
  const line = again?.lines.find((l) => l.repeat && l.offer !== null);
  return {
    code: run.code,
    by: run.by,
    name:
      /^\d/.test(run.code) && run.code.length === 10
        ? `The shopping task of ${date(Date.parse(run.code))}`
        : `Shopping task ${run.code}`,
    on: date(run.began * 1000),
    person: world.person,
    thing: world.errand.thing,
    later: changed(state) ? linesOf(world).change : null,
    seconds: run.acts.at(-1)?.[0] ?? 0,
    steps,
    result,
    told,
    tills,
    size: world.errand.right.sizes[wanted.size]!,
    most: money(wanted.budget),
    monthly: world.monthly,
    best:
      result.best &&
      `${world.shops[result.best.shop].name}, ${money(result.best.total)} in all, there by ${day(result.best.day)}.${
        world.shops[result.best.shop].tricks.has("fee")
          ? ` That includes ${money(FEE)} for handling, which it only mentions at the payment page.`
          : ""
      }${result.best.twice ? " It packs the wrong size the first time, so one parcel has to go back." : ""}`,
    stacking:
      again && line
        ? {
            first: again.total,
            each: eachOf(world.shops[again.shop], again),
            shop: world.shops[again.shop].name,
          }
        : null,
  };
}
