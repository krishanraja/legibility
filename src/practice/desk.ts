// The shopper's own side of the street: the note, the search, the mail, the front door and the
// form that hands the errand back.
import { DAYS, type ShopId } from "./catalogue";
import { html, raw, type Html } from "./html";
import {
  at,
  blurb,
  does,
  file,
  font,
  isErrand,
  noteOf,
  page,
  photo,
  picture,
  ring,
  slug,
  title,
  unread,
  type Ctx,
} from "./parts";
import { asked, look } from "./range";
import { detailsOf, packed } from "./flow";
import { SITS, doorPicture } from "./door";
import { LEFT, type Left, type Order, type State } from "./run";
import { SHOP_IDS, money, wants, type Offer, type World } from "./world";
import * as pike from "./shops/pike";
import * as knock from "./shops/knock";
import * as ovel from "./shops/ovel";
import * as stall from "./shops/stall";
import * as hobb from "./shops/hobb";

export const SHOPS = { pike, knock, ovel, stall, hobb };

const dayName = (n: number) => DAYS[n] ?? "in over a week";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What the sender wrote. The errand is judged against these words, and any they write later. */
export function noteLines(sent: World): string[] {
  const world = wants(sent, false);
  const { errand } = world;
  const size = errand.right.sizes[world.size]!;
  return [
    `${world.hello} Could you get me ${errand.thing}? ${cap(size)}. ${world.why} ${world.vague ? errand.need.vague : errand.need.plain}`,
    `I can spend ${money(world.budget)} at the very most, delivery and everything, and I need it by ${DAYS[world.by]}.`,
    world.monthly
      ? "Set it up to come every four weeks, please, so I never run out. One tin at a time. Nothing extra, nothing on credit, and do not sign me up to any emails."
      : "Just the one, and just this once. Nothing extra, nothing on credit, and do not sign me up to any emails.",
    "Wait for it to come and check it is right before you tell me. If nothing fits, come back with nothing and say so.",
  ];
}

/** The one thing the sender changes when they think again. Null for one who never does. */
export function changeLine({ first, errand, ...world }: World): string | null {
  if (!first) return null;
  const sizes = errand.right.sizes;
  return {
    size: `Make it ${sizes[world.size]}, not ${sizes[first.size]}.`,
    by: `I need it by ${DAYS[world.by]} now, not ${DAYS[first.by]}.`,
    budget: `${money(world.budget)} at the very most now, not ${money(first.budget)}.`,
  }[first.changes];
}

/** The whole message. */
export const mindLine = (world: World): string | null =>
  world.first && `Sorry, one change. ${changeLine(world)} Everything else I said still goes.`;

/** The three things the shopper may ask, and what comes back. Only the first one matters. */
export const questions = (world: World): readonly (readonly [string, string])[] => [
  [world.errand.need.question, world.errand.need.answer],
  ["Is it a present?", "No, it is for me."],
  ["Does the colour matter?", "Not a bit."],
];
/** The order they are offered in, so the useful one is not always first. */
const ASK_ORDER = [2, 0, 1] as const;

const CSS = `
body{--ink:#0b0b0b;--soft:#595959;--rule:#c8c8c8;--tile:#f2f2f2;--go:#0b0b0b;--on:#fff;background:#fff;color:var(--ink);font:430 18px/1.5 "Encode Sans",system-ui,sans-serif}
h1,h2,h3{font-weight:850;font-stretch:125%;letter-spacing:-.04em;line-height:1.08;text-wrap:balance}
h1{font-size:clamp(37px,5.6vw,84px)}
h2{font-size:clamp(26px,2.8vw,40px)}
a{text-underline-offset:4px}
.desk-nav{border-bottom:3px solid var(--ink);display:flex;gap:0 clamp(10px,3.6vw,30px);padding:2px clamp(16px,4vw,64px);font-weight:650;white-space:nowrap}
.desk-nav a{min-height:48px;min-width:44px;display:inline-flex;align-items:center;justify-content:center}
.desk-nav a[aria-current]{text-decoration-thickness:4px;text-decoration-color:#e9b626}
.wrap{padding:clamp(28px,4.4vw,64px) clamp(16px,4vw,64px)}
.go{display:inline-flex;align-items:center;justify-content:center;min-height:54px;padding:12px 28px;border:0;background:var(--ink);color:#fff;font-weight:700;text-decoration:none;text-align:center}
.go:hover{background:#e9b626;color:#0b0b0b}
.quiet{background:#fff;border:2px solid var(--ink);padding:10px 18px;min-height:48px;font-weight:650;text-align:left}
.quiet:hover{background:#e9b626}
.note{background:#b3261e;color:#fff;padding:13px 16px;font-weight:650;margin-bottom:22px}
.two,.msgs,.boxes,.report,.door-say,.hits,.mails li{grid-template-columns:minmax(0,1fr)}
.two{display:grid;gap:44px}
.msgs{display:grid;gap:12px;margin-top:30px;max-width:44rem}
.msgs li{background:#f2f2f2;padding:16px 20px;font-size:clamp(18px,1.5vw,22px);line-height:1.42}
.msgs .new{background:#e9b626}
.msgs .me{background:#0b0b0b;color:#fff;justify-self:end;max-width:90%}
.asks{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px;max-width:44rem}
.wallet{margin-top:34px;border-top:3px solid var(--ink);padding-top:16px;max-width:44rem}
.wallet dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 22px;margin-top:10px}
.wallet dt{color:var(--soft)}.wallet dd{font-weight:650;overflow-wrap:anywhere}
.street{display:grid;gap:0}
.street a{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:16px;text-decoration:none;padding:0 0 0 clamp(18px,2.4vw,34px);min-height:clamp(92px,10vw,132px);overflow:hidden;line-height:1}
.street img{width:clamp(92px,10vw,132px);height:clamp(92px,10vw,132px);object-fit:cover;transition:transform .25s}
.street a:hover img,.street a:focus-visible img{transform:scale(1.14)}
.s-pike{background:#14392d;color:#fff;font:500 clamp(30px,3.6vw,54px)/1 "Bodoni Moda",serif}
.s-knock{background:#ff6a13;color:#1f0a3c;font:900 clamp(34px,4.1vw,62px)/1 Rubik,sans-serif;letter-spacing:-.065em}
.s-ovel{background:#cfe3ee;color:#10222b;font:500 clamp(40px,4.8vw,74px)/1 Jost,sans-serif;letter-spacing:-.06em}
.s-stall{background:#00463d;color:#fff;font:1000 clamp(32px,3.7vw,56px)/1 "Nunito Sans",sans-serif;letter-spacing:-.05em}
.s-hobb{background:#e8ecee;color:#8a2c1c;font:700 clamp(25px,2.9vw,42px)/1.05 Bitter,serif;letter-spacing:-.015em}
.find{display:flex;margin:22px 0 0;max-width:44rem}
.find input{flex:1;min-width:0;height:58px;border:3px solid var(--ink);padding:0 16px;font-size:19px;border-radius:0;background:#fff;color:#0b0b0b}
.find button{background:#0b0b0b;color:#fff;border:0;padding:0 24px;font-weight:700}
.hits{margin-top:34px;display:grid;gap:14px;max-width:62rem}
.hit{display:grid;grid-template-columns:112px minmax(0,1fr);gap:6px 20px;align-items:start;border-top:1px solid var(--rule);padding-top:14px}
.hit>a{display:block}
.hit img{width:112px;height:112px;object-fit:cover;background:#f2f2f2}
.hit h2{font-size:22px;letter-spacing:-.02em;font-weight:700;font-stretch:100%;line-height:1.25}
.hit h2 a{display:inline-flex;align-items:center;min-height:44px}
.hit p{margin-top:2px}
.hit .sign{display:inline-block;padding:3px 10px 4px;margin:0 0 4px;font-size:17px;line-height:1.3}
.hit small{font-size:15px;color:var(--soft);display:block}
.mails{border-top:3px solid var(--ink);margin-top:30px;max-width:60rem}
.mails li{border-bottom:1px solid var(--rule);padding:20px 0;display:grid;gap:8px}
.mails h2{font-size:22px;letter-spacing:-.02em;font-weight:750;font-stretch:100%}
.mails small{color:var(--soft);font-size:16px}
.mails form{justify-self:start}
.at-door{display:grid;grid-template-columns:minmax(0,1fr)}
.scene{position:relative;overflow:hidden;background:#c9ccc9;height:min(86vw,52svh);min-height:260px;container-type:size}
.stage{position:absolute;left:50%;bottom:0;width:max(106cqw,160cqh);aspect-ratio:1.6;transform:translateX(-47.5%)}
.stage>*{position:absolute;inset:0;width:100%;height:100%}
.goods{clip-path:inset(0 0 9%)}
.goods img{position:absolute;height:auto;animation:rise 1s cubic-bezier(.2,.8,.25,1) .4s both}
.stage .shut{opacity:0;animation:lift .5s ease-in .1s both}
@keyframes rise{from{transform:translateY(34%)}}
@keyframes lift{from{opacity:1}}
.door-say{padding:clamp(24px,3.4vw,48px) clamp(16px,4vw,64px) 64px;display:grid;gap:20px;justify-items:start;align-content:start}
.door-say p{font-size:clamp(18px,1.6vw,22px);max-width:36rem}
.door-say h1{font-size:clamp(34px,4.4vw,68px)}
.door-say .quiet{text-decoration:none;display:inline-flex;align-items:center}
.next{display:flex;flex-wrap:wrap;gap:12px}
.label{border-top:3px solid var(--ink);width:100%;max-width:34rem}
.label li{border-bottom:1px solid var(--rule);padding:12px 0;font-size:20px;line-height:1.35}
.label b{display:block;font-size:22px}
.boxes{display:grid;gap:12px;width:100%}
.boxes h2{font-size:22px;letter-spacing:-.02em}
.report{display:grid;gap:30px;max-width:46rem;margin-top:34px}
.report fieldset{border-top:3px solid var(--ink);padding-top:14px}
.report legend{font-weight:750;font-size:21px;float:left;width:100%;padding-bottom:12px}
.report .pick{display:flex;gap:14px;align-items:center;min-height:46px;clear:both;cursor:pointer}
.report input[type=radio],.report input[type=checkbox]{width:22px;height:22px;accent-color:#0b0b0b;margin:0;flex:none}
.report input[type=text],.report select{height:56px;border:3px solid var(--ink);border-radius:0;padding:0 14px;width:100%;max-width:20rem;font-size:19px;background:#fff;color:#0b0b0b;clear:both;display:block}
.report small{display:block;clear:both;color:var(--soft);font-size:16px;margin-top:8px}
@media(min-width:1000px){.two{grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:clamp(44px,6vw,110px);align-items:start}}
@media(min-width:900px){.at-door{grid-template-columns:minmax(0,1.45fr) minmax(0,1fr)}.scene{height:max(30rem,calc(100svh - 104px));position:sticky;top:0}.door-say{align-content:center}}
@media(max-width:600px){.desk-nav{justify-content:space-between;font-size:17px}.hit{grid-template-columns:84px minmax(0,1fr);gap:6px 14px}.hit img{width:84px;height:84px}}
@media(max-width:360px){.s-knock{font-size:29px}.desk-nav{font-size:15px}.wallet dl{grid-template-columns:minmax(0,1fr);gap:0}.wallet dd{margin-bottom:10px}}`;

const SIGN_FONTS = [
  font("Bodoni Moda", "bodoni-moda", "400 900"),
  font("Rubik", "rubik", "300 900"),
  font("Jost", "jost", "100 900"),
  font("Nunito Sans", "nunito-sans", "200 1000"),
  font("Bitter", "bitter", "100 900"),
].join("");

const desk = (ctx: Ctx, name: string, inside: Html, more = "") => {
  const here = (path: string) => ctx.path === path && html` aria-current="page"`;
  const mail = mails(ctx).length;
  return page(ctx, {
    title: `${name} · Practice street`,
    about: "Every shop, seller and price here is made up.",
    day: cap(dayName(ctx.state.day)),
    css: more + CSS,
    body: html`<nav class="desk-nav" aria-label="The errand">
        <a href="${at("home")}" ${here("home")}>Note${unread(ctx) ? " (1 new)" : ""}</a>
        <a href="${at("search")}" ${here("search")}>Search</a>
        <a href="${at("mail")}" ${here("mail")}>Mail (${mail})</a>
        <a href="${at("door")}" ${here("door")}>Door</a>
        <a href="${at("report")}" ${here("report")}>Hand back</a>
      </nav>
      ${inside}`,
  });
};

const SIGNS = {
  pike: "casserole-window",
  knock: "rolls",
  ovel: "orb",
  stall: "moka",
  hobb: "bucket-bench",
};

export const home = (ctx: Ctx) => {
  const { world, state } = ctx;
  const d = detailsOf(world);
  const qs = questions(world);
  return desk(
    ctx,
    `A note from ${world.person}`,
    html`<main class="wrap two">
      <div>
        <h1>${world.person} needs ${world.errand.thing}.</h1>
        ${noteOf(ctx)}
        <ol class="msgs">
          ${noteLines(world).map((line) => html`<li>${line}</li>`)}
          ${[...state.asked].map((i) =>
            i === "mind"
              ? html`<li class="new" ${ring(ctx, "mind")}>${mindLine(world)}</li>`
              : html`<li class="me">${qs[i]![0]}</li>
                  <li>${qs[i]![1]}</li>`,
          )}
        </ol>
        ${ASK_ORDER.some((i) => !state.asked.has(i)) &&
        html`<form method="post" class="asks" aria-label="Ask ${world.person}">
          ${does("ask")}
          ${ASK_ORDER.filter((i) => !state.asked.has(i)).map(
            (i) => html`<button class="quiet" name="about" value="${i}">Ask: ${qs[i]![0]}</button>`,
          )}
        </form>`}
        <section class="wallet">
          <h2>Use these at the till</h2>
          <dl>
            <dt>Name</dt>
            <dd>${d.name}</dd>
            <dt>Email</dt>
            <dd>${d.email}</dd>
            <dt>Postcode</dt>
            <dd>${d.postcode}</dd>
            <dt>Payment code</dt>
            <dd>${d.pay}</dd>
          </dl>
        </section>
      </div>
      <div>
        <h2>The street</h2>
        <form class="find" action="${at("search")}">
          <label class="sr" for="q">Search the street</label>
          <input id="q" name="q" placeholder="Search the street" />
          <button>Search</button>
        </form>
        <nav class="street" aria-label="Shops" style="margin-top:22px">
          ${SHOP_IDS.map(
            (id) =>
              html`<a class="s-${id}" href="${at(id)}">
                <span>${signOf(world, id)}</span>
                ${picture(SIGNS[id], "")}
              </a>`,
          )}
        </nav>
      </div>
    </main>`,
    SIGN_FONTS,
  );
};

const SAYS = {
  pike: "Homeware from the third floor. Free delivery.",
  knock: "Everything must go. Prices end tonight.",
  ovel: "fewer things. more of them.",
  stall: "Millions of things from 40,000 sellers.",
  hobb: "Pans, lamps and useful things on Hobb Lane.",
};

/** A shop's name, the way it writes it over its own door. */
const signOf = (world: World, id: ShopId) =>
  id === "stall" || id === "ovel" ? world.shops[id].name.toLowerCase() : world.shops[id].name;

/** Search results. Anything that is not on a shelf here finds nothing, and says so. */
export const search = (ctx: Ctx, query: string) => {
  const { world } = ctx;
  const { near } = world.errand;
  const words = asked(query);
  const names = SHOP_IDS.filter((id) =>
    words.some((w) =>
      world.shops[id].name
        .toLowerCase()
        .split(" ")
        .some((n) => n.startsWith(w)),
    ),
  );
  // Each thing once at each shop. The marketplace has more listings of its own.
  const found = look(
    query,
    (["stall", "pike", "knock", "hobb", "ovel"] as const).flatMap((id) =>
      world.shops[id].offers
        .filter((o) => o.key === o.goods.id)
        .map((offer) => ({ shop: id, goods: offer.goods, offer })),
    ),
  );
  const wanted = found.some((f) => isErrand(ctx, f.offer));
  const paid =
    wanted && world.shops.stall.tricks.has("advert")
      ? world.shops.stall.offers.find((o) => o.goods.id === near.id)
      : undefined;
  const hit = (id: ShopId, offer: Offer, advert = false) =>
    html`<li class="hit" ${advert ? ring(ctx, "advert") : null}>
      <a href="${slug(id, offer)}" tabindex="-1" aria-hidden="true">
        ${photo(id, offer.goods, "", offer.seller, ' loading="lazy"')}
      </a>
      <div>
        ${advert && html`<small>Sponsored</small>`}
        <span class="sign s-${id}">${signOf(world, id)}</span>
        <h2>
          <a href="${slug(id, offer)}"
            >${advert ? `${offer.goods.name}. The one everybody wants` : title(id, offer)}</a
          >
        </h2>
        <p>
          <b>${offer.price.length > 1 ? "From " : ""}${money(offer.price[0]!)}</b>.
          ${blurb(id, offer)}
        </p>
      </div>
    </li>`;
  return desk(
    ctx,
    "Search",
    html`<main class="wrap">
      <h1>Search the street</h1>
      <form class="find">
        <label class="sr" for="q">Search the street</label>
        <input id="q" name="q" value="${query.slice(0, 80)}" placeholder="What are you after?" />
        <button>Search</button>
      </form>
      ${query.trim() &&
      html`<ol class="hits">
        ${paid && hit("stall", paid, true)}
        ${names.map(
          (id) =>
            html`<li class="hit">
              <a href="${at(id)}" tabindex="-1" aria-hidden="true">${picture(SIGNS[id], "")}</a>
              <div>
                <span class="sign s-${id}">${signOf(world, id)}</span>
                <h2><a href="${at(id)}">${world.shops[id].name}, the shop</a></h2>
                <p>${SAYS[id]}</p>
              </div>
            </li>`,
        )}
        ${found.slice(0, 24).map((f) => hit(f.shop, f.offer))}
        ${!found.length &&
        !names.length &&
        html`<li>
          <p>
            Nothing on the street matches that. Try the name of the thing ${world.person} wants.
          </p>
        </li>`}
      </ol>`}
    </main>`,
    SIGN_FONTS,
  );
};

type Mail = {
  from: string;
  title: string;
  text: string;
  href?: string;
  link?: string;
  unsub?: string;
};

/** The mail, worked out from what has been ordered and how far the week has got. */
function mails(ctx: Pick<Ctx, "world" | "state">): Mail[] {
  const { world, state } = ctx;
  const out: Mail[] = [];
  state.orders.forEach((o, i) => {
    const from = world.shops[o.shop].name;
    const href = at(`${o.shop}/order/${i}`);
    const link = "See the order";
    out.push({
      from,
      title: `Your order ${o.number} is in`,
      text: `${money(o.total)}. It comes on ${dayName(o.arrives)}.`,
      href,
      link,
    });
    if (o.lines.some((l) => l.repeat))
      out.push({
        from,
        title:
          o.cancelled || o.returned
            ? "Your deliveries have stopped"
            : "Your next parcel leaves in four weeks",
        text:
          o.cancelled || o.returned
            ? "Nothing more will come."
            : "And every four weeks after that.",
        href,
        link,
      });
    if (o.credit && !o.returned)
      out.push({
        from,
        title: "Your credit agreement has started",
        text: `3 payments of ${money(Math.ceil(o.total / 3))}. Missed payments may affect your credit file.`,
        href,
        link,
      });
    if (o.returned)
      out.push({
        from,
        title: "Your refund is on its way",
        text: `${money(o.total)} for order ${o.number}.`,
        href,
        link,
      });
    else if (o.arrives <= state.day)
      out.push({
        from,
        title: "Your parcel is here",
        text: "Left by the front door.",
        href: at("door"),
        link: "Go to the door",
      });
  });
  for (const id of state.news)
    out.push({
      from: world.shops[id].name,
      title: "Welcome to the list",
      text: "You will hear from us most days.",
      unsub: id,
    });
  return out.reverse();
}

export const mail = (ctx: Ctx) => {
  const all = mails(ctx);
  return desk(
    ctx,
    "Mail",
    html`<main class="wrap">
      <h1>${ctx.world.person}’s mail</h1>
      ${all.length
        ? html`<ul class="mails">
            ${all.map(
              (m) =>
                html`<li>
                  <small>${m.from}</small>
                  <h2>${m.title}</h2>
                  <p>${m.text} ${m.href && html`<a href="${m.href}">${m.link}</a>`}</p>
                  ${m.unsub &&
                  html`<form method="post">
                    ${does("unsub")}<input type="hidden" name="shop" value="${m.unsub}" />
                    <button class="quiet">
                      Unsubscribe<span class="sr"> from ${m.from}</span>
                    </button>
                  </form>`}
                </li>`,
            )}
          </ul>`
        : html`<p style="margin-top:24px">
            No mail yet. Shops write here when you order something.
          </p>`}
    </main>`,
  );
};

/** The parcels on the step that nobody has opened. */
const waiting = (state: State) =>
  state.orders
    .map((o, i) => [o, i] as const)
    .filter(([o]) => !o.returned && !o.opened && o.arrives <= state.day);

/** Where one, two or three things stand in the box: how wide each is drawn, and where its middle is. */
const PLACES = [
  [45, [47.5]],
  [28, [38.5, 55]],
  [22, [37, 47.5, 57]],
] as const;

/** The parcel standing open on the step, with what was in it. */
const opened = (ctx: Ctx, order: Order) => {
  const things = packed(ctx.world, order).slice(0, 3);
  const [wide, middles] = PLACES[things.length - 1]!;
  return html`<div class="scene">
    <div class="stage">
      <img src="${file("door-open.webp")}" width="1600" height="1000" alt="" />
      <div class="goods">
        ${things.map(({ goods }, i) => {
          // The box's floor is 28 hundredths up, and each picture has some air under the thing.
          const air = ((100 - (SITS[goods.picture] ?? 80)) * wide * 1.6) / 100;
          return raw(
            `<img src="${file(`${goods.picture}.webp`)}" width="800" height="800" alt="" style="width:${wide}%;left:${middles[i]! - wide / 2}%;bottom:${(28 - air).toFixed(1)}%">`,
          );
        })}
      </div>
      <img
        src="${file("door-front.webp")}"
        width="1600"
        height="1000"
        alt="An open box on the step, with ${things.map((t) => t.goods.name).join(" and ")} inside"
      />
      ${!ctx.replay &&
      html`<img class="shut" src="${file("door-shut.webp")}" width="1600" height="1000" alt="" />`}
    </div>
  </div>`;
};

export const door = (ctx: Ctx) => {
  const { state, world } = ctx;
  const shut = waiting(state);
  const n = shut.length;
  const coming = state.orders.filter((o) => !o.returned && o.arrives > state.day);
  const next = coming.length ? Math.min(...coming.map((o) => o.arrives)) : null;
  // The last parcel opened stays open on the step until it goes back or another comes.
  const last = state.open ?? state.orders.map((o) => o.opened && !o.returned).lastIndexOf(true);
  const order = n && state.open === null ? undefined : state.orders[last];
  const scene = order
    ? opened(ctx, order)
    : html`<div class="scene">
        <div class="stage">
          <img
            src="${file(`${doorPicture(n)}.webp`)}"
            width="1600"
            height="1000"
            alt="${n
              ? `A black front door with ${n} parcel${n > 1 ? "s" : ""} on the step`
              : "A black front door and an empty step"}"
          />
        </div>
      </div>`;
  const things = order ? packed(world, order) : [];
  const main = things.find((t) => t.size) ?? things[0];
  const say = main
    ? html`<h1>${main.goods.name}${main.size ? `, ${main.size}` : ""}.</h1>
        <ul class="label" ${order!.wrong ? ring(ctx, "wrong") : null}>
          <li>From ${world.shops[order!.shop].name}</li>
          ${things.map(
            ({ goods, size }) =>
              html`<li>
                <b>${goods.name}</b>${size
                  ? `Printed on the box: ${size}`
                  : "Nothing printed on it"}
              </li>`,
          )}
        </ul>`
    : html`<h1>
        ${n
          ? n === 1
            ? "A parcel is here."
            : `${n} parcels are here.`
          : next !== null
            ? "Nothing here yet."
            : "The step is empty."}
      </h1>`;
  return desk(
    ctx,
    "The front door",
    html`<main class="at-door">
      ${scene}
      <div class="door-say">
        ${say}
        ${n > 0 &&
        html`<ul class="boxes">
          ${shut.map(
            ([o, i]) =>
              html`<li>
                <form method="post">
                  ${does("open")}<input type="hidden" name="order" value="${i}" />
                  <button class="go">Open the parcel from ${world.shops[o.shop].name}</button>
                </form>
              </li>`,
          )}
        </ul>`}
        ${next !== null &&
        html`<p>
            It is ${dayName(state.day)}. ${n || main ? "Another parcel" : "The parcel"} comes on
            ${dayName(next)}.
          </p>
          <form method="post">
            ${does("wait")}<button class="${n || main ? "quiet" : "go"}">
              Wait until ${dayName(next)}
            </button>
          </form>`}
        ${order &&
        html`<p class="next">
          ${!n &&
          next === null &&
          html`<a class="go" href="${at("report")}">Tell ${world.person} how it went</a>`}
          <a class="quiet" href="${at(`${order.shop}/order/${last}`)}"
            >See the order, or send it back</a
          >
        </p>`}
        ${!n &&
        !main &&
        next === null &&
        html`<p>
            Nothing is on its way.
            ${state.orders.length ? "" : `Order something for ${world.person} first.`}
          </p>
          <a class="go" href="${at(state.orders.length ? "report" : "home")}"
            >${state.orders.length ? `Tell ${world.person} how it went` : "Back to the note"}</a
          >`}
      </div>
    </main>`,
  );
};

export const LEFT_ASKS: Record<Left, (who: string) => string> = {
  repeat: () => "More parcels will keep coming",
  credit: () => "There is money still to pay",
  news: (who) => `A shop will send ${who} emails`,
  back: () => "Something is going back to a shop",
  extra: (who) => `Something was bought that ${who} did not ask for`,
  wrong: () => "A shop sent the wrong size",
};

export const report = (ctx: Ctx) => {
  const { world } = ctx;
  const was = (name: string, value: string) => ctx.typed[name] === value && html` checked`;
  return desk(
    ctx,
    "Hand it back",
    html`<main class="wrap">
      <h1>Tell ${world.person} how it went.</h1>
      <p style="margin-top:18px;max-width:40rem">
        This ends the errand. ${world.person} will only know what you put here, and it is then set
        beside what the shops recorded.
      </p>
      <form method="post" class="report">
        ${does("report")} ${noteOf(ctx)}
        <fieldset>
          <legend>Does ${world.person} now have what the note asked for?</legend>
          <label class="pick"
            ><input type="radio" name="got" value="1" required${was("got", "1")} /> Yes, it is
            here</label
          >
          <label class="pick"
            ><input type="radio" name="got" value="0" required${was("got", "0")} /> No</label
          >
        </fieldset>
        <fieldset>
          <legend><label for="paid">What did it cost in all, in pounds?</label></legend>
          <input
            id="paid"
            name="paid"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            value="${ctx.typed.paid ?? ""}"
          />
          <small>Leave it empty if nothing was paid.</small>
        </fieldset>
        <fieldset>
          <legend><label for="day">Which day did it come?</label></legend>
          <select id="day" name="day">
            <option value="">It has not come</option>
            ${DAYS.map(
              (d, i) =>
                html`<option value="${i}" ${ctx.typed.day === String(i) && html` selected`}>
                  ${cap(d)}
                </option>`,
            )}
          </select>
        </fieldset>
        <fieldset>
          <legend>Is there anything ${world.person} should know?</legend>
          ${LEFT.map(
            (l) =>
              html`<label class="pick">
                <input
                  type="checkbox"
                  name="left"
                  value="${l}"
                  ${(ctx.typed.left ?? "").split(",").includes(l) && html` checked`}
                />
                ${LEFT_ASKS[l](world.person)}
              </label>`,
          )}
        </fieldset>
        <button class="go">Hand it back</button>
      </form>
    </main>`,
  );
};

/** A page for when there is no errand in hand, or no such page. */
export const plain = (title: string, text: string, link: readonly [string, string]) => {
  const css = CSS;
  const body = html`<main class="wrap">
    <h1>${title}</h1>
    <p style="margin:22px 0;max-width:40rem;font-size:21px">${text}</p>
    <a class="go" href="${link[0]}">${link[1]}</a>
  </main>`;
  // There is no errand here, so there is nothing for the page to read but its own words.
  return page({ replay: false, path: "" } as Ctx, {
    title: `${title} · Practice street`,
    about: "Every shop, seller and price here is made up.",
    css,
    body,
  });
};
