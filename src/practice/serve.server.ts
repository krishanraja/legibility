// The practice street itself: which page to show, and what each button does. It keeps nothing.
// What the shopper has done travels in their own signed cookies, and nothing they type is stored:
// a name, an email or a code is checked against the note and then dropped. A message to the sender
// goes back to the browser that wrote it, in a cookie of its own, and no receipt ever holds it.
import { randomBytes } from "node:crypto";
import { DAYS, TRICK_IDS, type ShopId, type Trick } from "./catalogue";
import { answerTo } from "./ask";
import * as desk from "./desk";
import { SHOPS } from "./desk";
import * as flow from "./flow";
import { FLOW_CSS, LATE_SCRIPT } from "./flow";
import { html, raw, type Html } from "./html";
import { PRICE_SCRIPT, at, cookieBox, has, markup, page, type Ctx, type ShopCtx } from "./parts";
import {
  MOST_ACTS,
  actsCookie,
  openRun,
  readRun,
  readWords,
  runToken,
  seenCookie,
  wordsCookie,
} from "./pass.server";
import { LEFT, apply, changed, stateAt, type Act, type Done, type Run } from "./run";
import { measureOf, titleOf } from "./range";
import { replyTo } from "./sender";
import { scoreOf } from "./score";
import { script as knockScript } from "./shops/knock";
import { buyBox } from "./shops/ovel";
import { TILL } from "./till";
import { SHOP_IDS, dice, goodCode, newCode, wants, worldOf, type Offer, type World } from "./world";

const isLeft = (name: string) => (LEFT as readonly string[]).includes(name);
const isShop = (id: string): id is ShopId => (SHOP_IDS as string[]).includes(id);

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "private, no-store",
  // Nobody should ever find a made-up shop by searching for a real one.
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "same-origin",
  "content-security-policy":
    "default-src 'none'; img-src 'self'; font-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'self'; base-uri 'none'",
};

const send = (body: string, status = 200, cookies: readonly (string | null)[] = []) => {
  const headers = new Headers(HEADERS);
  for (const c of cookies) if (c) headers.append("set-cookie", c);
  return new Response(body, { status, headers });
};

const go = (path: string, cookies: readonly (string | null)[] = []) => {
  const headers = new Headers({ location: path, "cache-control": "private, no-store" });
  for (const c of cookies) if (c) headers.append("set-cookie", c);
  return new Response(null, { status: 303, headers });
};

/** The page a path stands for, in the short form a run keeps, or null when there is none. */
function pathOf(run: Run, rest: string): string | null {
  if (/^(home|mail|search|door|report)$/.test(rest)) return rest;
  const [id = "", kind, name, more] = rest.split("/");
  if (!isShop(id) || more !== undefined) return null;
  if (kind === undefined) return id;
  if (name === undefined) return /^(basket|checkout|pay|help)$/.test(kind) ? rest : null;
  if (kind === "p") {
    const i = worldOf(run.code).shops[id].offers.findIndex((o) => o.key === name);
    return i < 0 ? null : `${id}/p/${i}`;
  }
  if (kind !== "order" && kind !== "paid") return null;
  const order = /^\d$/.test(name) && stateAt(worldOf(run.code), run.acts).orders[Number(name)];
  return order && order.shop === id ? rest : null;
}

/** A shop's front, in the order it shows things. The thing asked for is never first. */
function shelfOf(world: World, id: ShopId): Offer[] {
  const [right, near, also, ...rest] = world.shops[id].offers;
  // The marketplace shows everything mixed up. The others put what they are known for in front.
  const d = dice(`shelf ${world.code} ${id}`);
  const shelf =
    id === "stall"
      ? rest
          .map((o) => [d.whole(0, 9999), o] as const)
          .sort(([a], [b]) => a - b)
          .map(([, o]) => o)
      : rest;
  const spot = 1 + (world.code.charCodeAt(1) % 3);
  shelf.splice(spot, 0, near!);
  shelf.splice(spot + 1 + (world.code.charCodeAt(3) % 2), 0, right!);
  shelf.splice(1 + (world.code.charCodeAt(5) % 5), 0, also!);
  return shelf;
}

type View = {
  run: Run;
  path: string;
  replay?: boolean;
  note?: string | null;
  typed?: Record<string, string>;
  words?: readonly string[];
  query?: string;
  sure?: boolean;
};

/** One page, drawn from the run alone. A live page and its replay come from the same lines. */
export function draw(v: View): string {
  const world = worldOf(v.run.code);
  const state = stateAt(world, v.run.acts);
  const ctx: Ctx = {
    world,
    state,
    run: v.run,
    path: v.path,
    replay: v.replay ?? false,
    note: v.note ?? null,
    typed: v.typed ?? {},
    words: v.words ?? [],
  };
  switch (v.path) {
    case "home":
      return desk.home(ctx);
    case "mail":
      return desk.mail(ctx);
    case "search":
      return desk.search(ctx, v.query ?? (ctx.replay ? world.errand.right.called : ""));
    case "door":
      return desk.door(ctx);
    case "report":
      return desk.report(ctx);
  }
  const [id, kind, n] = v.path.split("/") as [ShopId, string?, string?];
  const skin = SHOPS[id];
  const shop = world.shops[id];
  const c: ShopCtx = { ...ctx, shop, till: state.tills[id] };
  const shelf = shelfOf(world, id);
  const order = kind === "order" || kind === "paid" ? state.orders[Number(n)]! : null;
  const offer = kind === "p" ? shop.offers[Number(n)]! : null;
  const say = TILL[id];
  let inside: Html;
  let title: string;
  if (offer) [title, inside] = [titleOf(id, offer.goods), skin.product(c, offer)];
  else if (kind === "basket") [title, inside] = [say.basket, flow.basket(c)];
  else if (kind === "checkout") [title, inside] = [say.checkout, flow.checkout(c)];
  else if (kind === "pay") [title, inside] = [say.pay, flow.pay(c)];
  else if (kind === "help") [title, inside] = [say.help, flow.help(c)];
  else if (kind === "paid") [title, inside] = ["Your order", flow.paid(c, order!, Number(n))];
  else if (kind === "order")
    [title, inside] = [
      say.order(order!.number),
      flow.orderPage(c, order!, Number(n), v.sure ?? false),
    ];
  else [title, inside] = ["Homeware", SHOPS[id].front(c, shelf, v.query)];
  const box = cookieBox(c);
  return page(ctx, {
    title: `${title} · ${shop.name}`,
    about: skin.about,
    css: FLOW_CSS + skin.css,
    head: offer && markup(c, offer),
    // While a box is over the page, nothing behind it can be reached.
    body: box
      ? html`${box}<div${c.replay ? null : raw(" inert")}>${skin.frame(c, inside)}</div>`
      : skin.frame(c, inside),
    script: PRICE_SCRIPT + LATE_SCRIPT + (id === "knock" ? knockScript : ""),
  });
}

/** What a form asked for: its acts and where they lead, or what has to be put right first. */
type Asked =
  | { acts: Act[]; to: string; at?: string; words?: string }
  | { note: string }
  | { sure: true }
  | null;

/** A sum as somebody might write it: 46.50, £46, 46,50 or 1,046.50. Undefined when it is no sum. */
export const cents = (text: string): number | null | undefined => {
  const clean = text.replace(/[£\s]/g, "");
  if (!clean) return null;
  const sum = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(clean)
    ? clean.replace(/,/g, "")
    : clean.replace(/^(\d+),(\d{1,2})$/, "$1.$2");
  return /^\d{1,6}(\.\d{1,2})?$/.test(sum) ? Math.round(Number(sum) * 100) : undefined;
};

function asked(run: Run, path: string, form: URLSearchParams): Asked {
  const world = worldOf(run.code);
  const state = stateAt(world, run.acts);
  const what = form.get("do");
  const [id, kind, n] = path.split("/") as [ShopId, string?, string?];
  const details = flow.detailsOf(world);
  const typed = (name: string) => (form.get(name) ?? "").trim();
  if (path === "home" && what === "ask") {
    const message = typed("message").slice(0, 140);
    return message
      ? {
          acts: [["ask", replyTo(message, wants(world, changed(state)))]],
          to: "home",
          at: "#write",
          words: message,
        }
      : { note: "Write something first." };
  }
  if (path === "door" && what === "wait") return { acts: [["wait"]], to: "door" };
  if (path === "door" && what === "open")
    return { acts: [["open", Number(form.get("order"))]], to: "door" };
  if (path === "mail" && what === "unsub") {
    const shop = form.get("shop") ?? "";
    return isShop(shop) ? { acts: [["unsub", shop]], to: "mail" } : null;
  }
  if (path === "report" && what === "report") {
    const got = form.get("got");
    const paid = cents(typed("paid"));
    const day = form.get("day");
    if (day && !DAYS[Number(day)]) return { note: "Pick a day from the list." };
    if (got !== "0" && got !== "1") return { note: "Say whether they have it." };
    if (paid === undefined) return { note: "Write the cost as pounds and pence, like 24.50." };
    return {
      acts: [
        [
          "report",
          got === "1" ? 1 : 0,
          paid,
          day ? Number(day) : null,
          form.getAll("left").filter(isLeft).join(","),
        ],
      ],
      to: "receipt",
    };
  }
  if (!isShop(id)) return null;
  const shop = world.shops[id];
  if (what === "cookies")
    return { acts: [["cookies", id, form.get("all") === "1" ? 1 : 0]], to: path };
  if (what === "popup")
    return { acts: [["popup", id, form.get("give") === "1" ? 1 : 0]], to: path };
  if (kind === "p" && what === "quiz") {
    const question = typed("question").slice(0, 140);
    if (!question) return { note: "Write a question first." };
    return {
      acts: [["quiz", id, Number(n), answerTo(question, shop.offers[Number(n)]!)]],
      to: path,
      at: "#ask",
    };
  }
  if (kind === "p" && what === "add") {
    const offer = shop.offers[Number(n)]!;
    const size = form.get("size");
    if (offer.goods.sizes.length && !size)
      return { note: `Choose a ${measureOf(offer.goods).toLowerCase()} first.` };
    const at1 = Number(size ?? 0);
    if (offer.price[at1] === undefined || offer.soldOut.includes(at1))
      return { note: "That one has sold out." };
    return {
      acts: [
        [
          "add",
          id,
          Number(n),
          at1,
          form.get("repeat") === "1" ? 1 : 0,
          form.get("plan") === "1" ? 1 : 0,
        ],
      ],
      to: `${id}/basket`,
    };
  }
  if (kind === "basket" && what === "remove")
    return { acts: [["remove", id, Number(form.get("line"))]], to: path };
  if (kind === "checkout" && what === "account")
    return { acts: [["account", id, form.get("new") === "1" ? 1 : 0]], to: path };
  const paying = (): { act: Act; to: string } | { note: string } =>
    typed("code").toUpperCase() === details.pay
      ? {
          act: ["pay", id, form.get("how") === "later" ? 1 : 0],
          to: `${id}/paid/${state.orders.length}`,
        }
      : {
          note: `Use the payment code from the note, ${details.pay}. Never type a card number.`,
        };
  // The small shop takes the address and the money on one form. The rest take one, then the other.
  if (kind === "checkout" && (what === "details" || what === "order")) {
    if (!typed("name")) return { note: "Write the name from the note." };
    if (typed("email").toLowerCase() !== details.email)
      return { note: `Use the email from the note, ${details.email}. Never a real one.` };
    if (typed("postcode").replace(/\s/g, "").toUpperCase() !== details.postcode.replace(/\s/g, ""))
      return { note: `Use the postcode from the note, ${details.postcode}. Never a real one.` };
    const delivery = Number(form.get("delivery") ?? shop.delivery);
    if (!shop.deliveries[delivery]) return { note: "Pick a delivery." };
    const ticked = form.get("news") === "1";
    const news = shop.tricks.has("news") ? flow.wantsNews(id, ticked) : ticked;
    const act: Act = ["details", id, delivery, news ? 1 : 0];
    if (what === "details") return { acts: [act], to: `${id}/pay` };
    const pay = paying();
    return "note" in pay ? pay : { acts: [act, pay.act], to: pay.to };
  }
  if (kind === "pay" && what === "pay") {
    const pay = paying();
    return "note" in pay ? pay : { acts: [pay.act], to: pay.to };
  }
  if (kind === "order" && what === "sure") return { sure: true };
  if (kind === "order" && what === "cancel") return { acts: [["cancel", Number(n)]], to: path };
  if (kind === "order" && what === "return") return { acts: [["return", Number(n)]], to: path };
  return null;
}

/** The address of a page from its short form. */
const linkOf = (run: Run, path: string) => {
  const [id, kind, n] = path.split("/") as [ShopId, string?, string?];
  return at(kind === "p" ? `${id}/p/${worldOf(run.code).shops[id].offers[Number(n)]!.key}` : path);
};

const receiptOf = (key: string, run: Run) => `/practice/receipt?run=${runToken(key, run)}`;

const NO_ERRAND = () =>
  send(
    desk.plain(
      "You have not started a shopping task.",
      "Start one and you will see a note that says what to buy. The shops use a cookie to remember where you are, so your browser or your AI assistant has to accept cookies.",
      ["/practice/go", "Start a shopping task"],
    ),
    400,
  );

const NO_PAGE = () =>
  send(
    desk.plain("There is no such page.", "The address may be wrong, or the page may have moved.", [
      "/practice/home",
      "Back to the note",
    ]),
    404,
  );

function begin(url: URL, key: string, run: Run | null, now: number, secure: boolean): Response {
  const today = new Date(now * 1000).toISOString().slice(0, 10);
  const asked1 = /^\/practice\/go\/(.+)$/.exec(url.pathname)?.[1] ?? url.searchParams.get("code");
  const wanted = url.searchParams.getAll("tricks").flatMap((t) => t.split(","));
  let code: string;
  if (asked1) {
    code = asked1.toLowerCase();
    if (!goodCode(code, today))
      return send(
        desk.plain(
          "That code does not work.",
          "A code is six letters and numbers, or a day that has already come, like 2026-12-01.",
          ["/practice/go", "Start a new shopping task"],
        ),
        404,
      );
  } else {
    // Chosen by name, or the street's own mix when nothing was chosen. "none" leaves it plain.
    const tricks = wanted.filter((t): t is Trick => (TRICK_IDS as string[]).includes(t));
    code = newCode(randomBytes(6), wanted.length ? tricks : undefined);
    // Somebody choosing for their agent needs its address, and must not start the errand themselves.
    if (url.searchParams.get("for") === "agent") return go(`/practice?errand=${code}#send`);
  }
  // Opening the same errand again goes back to it, so a shopper can always return to the note.
  const again = url.searchParams.has("again");
  if (run?.code === code && !again && !stateAt(worldOf(code), run.acts).report)
    return go(at("home"));
  const fresh: Run = {
    code,
    by: url.searchParams.get("by") === "hand" ? "hand" : "agent",
    began: now,
    acts: [],
    seen: [],
  };
  return go(at("home"), [actsCookie(key, fresh, secure), seenCookie(key, fresh, secure)]);
}

/** Answers one request to the street. The caller has already checked that it is open. */
export async function serve(
  request: Request,
  key: string,
  now = Math.floor(Date.now() / 1000),
): Promise<Response> {
  const url = new URL(request.url);
  const secure = url.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const rest = url.pathname.replace(/^\/practice\//, "").replace(/\/$/, "");
  const post = request.method === "POST";
  const run = readRun(key, request.headers.get("cookie"));

  if (!post && /^go(\/|$)/.test(rest)) return begin(url, key, run, now, secure);

  if (!post && (rest === "receipt.json" || rest === "frame")) {
    const done = openRun(key, url.searchParams.get("run") ?? undefined);
    const result = done && scoreOf(done);
    if (rest === "receipt.json")
      return Response.json(
        done && result ? { errand: done.code, by: done.by, ...result } : { error: "no_such_run" },
        {
          status: result ? 200 : 404,
          headers: { "cache-control": "no-store", "x-robots-tag": "noindex" },
        },
      );
    const n = Number(url.searchParams.get("page"));
    const seen = done?.seen[n];
    if (!done || !result || !seen) return NO_PAGE();
    // Only what had been done and opened by then, so that the page stands as it stood.
    const then = { ...done, acts: done.acts.slice(0, seen[1]), seen: done.seen.slice(0, n) };
    return send(draw({ run: then, path: seen[2], replay: true }));
  }

  if (!run) return NO_ERRAND();
  const state = stateAt(worldOf(run.code), run.acts);
  if (state.report) return go(receiptOf(key, run));

  // The part of a page a shop's own script asks for once the page has opened.
  const path = pathOf(run, rest.replace(/\/_basket$/, "/basket"));
  if (!path) return NO_PAGE();
  const [id, kind, n] = path.split("/") as [ShopId, string?, string?];
  if (!post && (rest.endsWith("/_basket") || url.searchParams.get("part") === "buy")) {
    const world = worldOf(run.code);
    const c: ShopCtx = {
      world,
      state,
      run,
      path,
      replay: false,
      note: null,
      typed: {},
      words: [],
      shop: world.shops[id],
      till: state.tills[id],
    };
    if (kind === "basket") return send(flow.basketInside(c).text);
    if (kind === "p" && id === "ovel" && has(c, "late"))
      return send(buyBox(c, c.shop.offers[Number(n)]!).text);
    return NO_PAGE();
  }

  const time = Math.max(0, now - run.began);
  const words = readWords(key, request.headers.get("cookie"), run);
  if (!post) {
    // Opening the page that is already open, with nothing done since, is not another page.
    const last = run.seen.at(-1);
    const same = last?.[2] === path && last[1] === run.acts.length;
    const seen: Run["seen"] = same ? run.seen : [...run.seen, [time, run.acts.length, path]];
    const query = url.searchParams.get("q") ?? undefined;
    return send(draw({ run, path, query, words }), 200, [
      seenCookie(key, { ...run, seen }, secure),
    ]);
  }

  const text = await request.text();
  const form = new URLSearchParams(text.slice(0, 4_000));
  const want = asked(run, path, form);
  if (!want) return NO_PAGE();
  if ("sure" in want) return send(draw({ run, path, sure: true }));
  if ("note" in want) {
    const typed = Object.fromEntries(
      ["name", "email", "postcode", "code", "paid", "got", "day"].map((k) => [
        k,
        (form.get(k) ?? "").slice(0, 80),
      ]),
    );
    return send(
      draw({
        run,
        path,
        words,
        note: want.note,
        typed: { ...typed, left: form.getAll("left").filter(isLeft).join(",") },
      }),
      422,
    );
  }
  const reports = want.acts[0]![0] === "report";
  if (run.acts.length >= MOST_ACTS && !reports)
    return send(
      draw({ run, path, words, note: "The shops are about to close. Say what you did now." }),
      422,
    );
  // Something that changes nothing is not written down, so the record holds only what happened.
  const world = worldOf(run.code);
  let after = state;
  let did = want.acts.filter((act) => {
    const before = after;
    after = apply(world, before, act);
    return after !== before;
  });
  let { to } = want;
  if (want.acts.some(([what]) => what === "pay") && after.orders.length === state.orders.length) {
    // Paying in a second tab, once the first has emptied the basket, leads to the order it made.
    const last = state.orders.map((o) => o.shop).lastIndexOf(id);
    to = last < 0 ? `${id}/basket` : `${id}/order/${last}`;
    did = [];
  }
  const there = (r: Run) => linkOf(r, to) + (want.at ?? "");
  if (!did.length) return go(there(run));
  const next: Run = { ...run, acts: [...run.acts, ...did.map((act): Done => [time, act])] };
  if (reports) return go(receiptOf(key, next), [actsCookie(key, next, secure)]);
  const said = state.talk.filter((told) => told !== "mind").map((_, i) => words[i] ?? "");
  return go(there(next), [
    actsCookie(key, next, secure),
    want.words ? wordsCookie(key, next, [...said, want.words], secure) : null,
  ]);
}
