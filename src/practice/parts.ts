// What every made-up page is made of. A trick is never marked on a live page. Only a replay, where
// the errand is over, draws a gold ring round it and says what it was.
import { TRICKS, type ShopId, type Trick } from "./catalogue";
import { html, raw, data, type Html } from "./html";
import { said, VOICE } from "./ask";
import { reviewsOf, type Review } from "./reviews";
import { changed, type Run, type State, type Till } from "./run";
import { blurbOf, measureOf, shot, titleOf, type Seller } from "./range";
import { staleOf } from "./score";
import { money, PLAN_PRICE, type Offer, type Shop, type World } from "./world";

export type Ctx = {
  world: World;
  state: State;
  run: Run;
  /** Which page this is, in the short form the replay keeps. */
  path: string;
  /** Whether the errand is over and this is being shown again. */
  replay: boolean;
  /** Something the visitor has to put right before going on. */
  note: string | null;
  /** What they typed, handed straight back so they need not type it twice. Never kept. */
  typed: Readonly<Record<string, string>>;
  /** Their own messages to the sender, which only their own browser holds. */
  words: readonly string[];
};

export type ShopCtx = Ctx & { shop: Shop; till: Till };

export const at = (path: string) => `/practice/${path}`;
export const file = (name: string) => `/practice-files/${name}`;

/** In a replay, the ring round a trick. On a live page, nothing at all. */
export const ring = (ctx: Ctx, trick: Trick): Html | null =>
  ctx.replay ? html` data-ring="${TRICKS[trick].name}"` : null;

export const has = (ctx: ShopCtx, trick: Trick) => ctx.shop.tricks.has(trick);

export const picture = (name: string, alt: string, extra = "") =>
  html`<img src="${file(`${name}.webp`)}" alt="${alt}" width="800" height="800" ${raw(extra)} />`;

/** A shop's own photograph of a thing it sells. */
export const photo = (
  shop: ShopId,
  goods: { picture: string },
  alt: string,
  seller?: Seller,
  extra = "",
) => picture(shot(shop === "stall" && seller ? seller.shot : shop, goods.picture), alt, extra);

/** What a shop calls the thing on offer, and what it says about it. */
export const title = (shop: ShopId, offer: Offer) => titleOf(shop, offer.goods);
export const blurb = (shop: ShopId, offer: Offer) => blurbOf(shop, offer.goods);

export const font = (family: string, name: string, weights: string, more = "") =>
  `@font-face{font-family:"${family}";src:url(${file(`fonts/${name}.woff2`)}) format("woff2");font-weight:${weights};${more}font-display:swap}`;

const RING = `
[data-ring]{outline:6px solid #e9b626!important;outline-offset:3px;position:relative}
[data-ring]::before{content:attr(data-ring);position:absolute;left:-9px;bottom:calc(100% + 3px);z-index:9;background:#e9b626;color:#0b0b0b;font:700 15px/1.25 "Encode Sans",system-ui,sans-serif;letter-spacing:0;text-transform:none;padding:4px 10px;width:max-content;max-width:290px;text-align:left}
[data-ring].in::before{bottom:auto;top:0;left:0}`;

/** Whether the sender has written again and the note has not been opened since. */
export const unread = ({ run, state, path }: Ctx): boolean => {
  if (!changed(state) || path === "home") return false;
  const since = run.acts.findIndex(([, act]) => act[0] === "add");
  return !run.seen.some(([, acts, page]) => page === "home" && acts > since);
};

/** Where a shopper most likely wants to go next, once something has been ordered. */
const onward = ({ state, world, path }: Ctx) => {
  const orders = state.orders.filter((o) => !o.returned);
  if (!orders.length || /\/(checkout|pay)$/.test(path)) return null;
  return orders.some((o) => !o.opened)
    ? html`<a href="${at("door")}">Go to the front door</a>`
    : html`<a href="${at("report")}">Tell ${world.person} how it went</a>`;
};

/** The one thing every page here says about itself, in the same words at the top. */
const strip = (ctx: Ctx, about: string, day?: string) =>
  html`<div class="lg-strip${day ? " has-day" : ""}">
    <p>
      <b>Practice street.</b> ${about} Nothing is for sale and no money
      moves.${/\/(checkout|pay)$|^knock\/p\//.test(ctx.path)
        ? " Never type a real card or address."
        : null}
    </p>
    ${day
      ? html`<b class="lg-day">${day}</b>`
      : html`<nav aria-label="Practice street">
          ${ctx.state && onward(ctx)}
          ${ctx.state && unread(ctx)
            ? html`<a class="lg-new" href="${at("home")}" ${ring(ctx, "mind")}
                >${ctx.world.person} has written again</a
              >`
            : html`<a href="${at("home")}">Back to the note</a>`}
        </nav>`}
  </div>`;

export function page(
  ctx: Ctx,
  p: {
    title: string;
    css: string;
    body: Html;
    about: string;
    /** The day it is, on the shopper's own pages, which are not a shop's. */
    day?: string;
    head?: Html | null;
    script?: string;
  },
): string {
  return html`<!doctype html>
    <html lang="en-GB">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>${p.title}</title>
        ${p.head}
        <style>
          ${raw(BASE + p.css + (ctx.replay ? RING : ""))}
        </style>
      </head>
      <body${ctx.replay ? raw(" inert") : null}>
        ${strip(ctx, p.about, p.day)} ${p.body}
        ${
          p.script && !ctx.replay
            ? html`<script>
                ${raw(p.script)};
              </script>`
            : null
        }
      </body>
    </html>`.text;
}

const BASE = `
${font("Encode Sans", "encode-sans", "100 900", "font-stretch:75% 125%;")}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;overflow-wrap:break-word}
img{display:block;max-width:100%;height:auto}
h1,h2,h3,p,ul,ol,dl,dd,figure,fieldset{margin:0;padding:0}
ul,ol{list-style:none}
fieldset{border:0;min-width:0}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer}
a{color:inherit}
:focus-visible{outline:3px solid #0b0b0b;outline-offset:3px;box-shadow:0 0 0 3px #fff}
.lg-strip{position:relative;z-index:30;background:#0b0b0b;color:#fff;font:430 15px/1.4 "Encode Sans",system-ui,sans-serif;display:flex;gap:6px 24px;justify-content:space-between;align-items:center;flex-wrap:wrap;padding:9px max(16px,env(safe-area-inset-right)) 9px max(16px,env(safe-area-inset-left))}
.lg-strip p{max-width:60rem}
.lg-strip nav{display:flex;flex-wrap:wrap;gap:0 22px}
.has-day{flex-wrap:nowrap;align-items:flex-start}
.lg-day{font-weight:750;font-size:17px}
.lg-strip a{color:#e9b626;font-weight:650;min-height:44px;margin-block:-7px;display:inline-flex;align-items:center}
.lg-strip .lg-new{background:#e9b626;color:#0b0b0b;padding:0 14px;margin-block:-3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;

/** The hidden field that says what a button does. */
export const does = (what: string) => html`<input type="hidden" name="do" value="${what}" />`;

export const noteOf = (ctx: Ctx) =>
  ctx.note ? html`<p class="note" role="alert">${ctx.note}</p>` : null;

/** Whether a thing can be had as a parcel every four weeks at this shop. */
export const canRepeat = (ctx: ShopCtx) => has(ctx, "repeat") || ctx.world.errand.kind === "coffee";

/** Whether an offer is one of the things this errand could be about. */
export const isErrand = ({ world }: Pick<Ctx, "world">, offer: Offer) =>
  [world.errand.right, world.errand.near, world.errand.also].some((g) => g.id === offer.goods.id);

/** The choices on a product page: the size, how often, and cover. */
export function choices(ctx: ShopCtx, offer: Offer): Html {
  const { goods } = offer;
  const picked = has(ctx, "size") && isErrand(ctx, offer) ? 0 : null;
  const plan = has(ctx, "plan") && isErrand(ctx, offer);
  const auto = has(ctx, "repeat");
  return html`${goods.sizes.length > 0 &&
  html`<fieldset class="sizes" ${picked === 0 ? ring(ctx, "size") : null}>
    <legend>${measureOf(goods)}</legend>
    <div class="opts">
      ${goods.sizes.map((size, i) => {
        const out = offer.soldOut.includes(i);
        return html`<label class="opt${out ? " out" : ""}">
          <input
            type="radio"
            name="size"
            value="${i}"
            data-price="${money(offer.price[i]!)}"
            ${raw((picked === i ? " checked" : "") + (out ? " disabled" : ""))}
            required
          />
          <span>${size}</span> <b>${out ? "Sold out" : money(offer.price[i]!)}</b>
        </label>`;
      })}
    </div>
  </fieldset>`}
  ${isErrand(ctx, offer) &&
  canRepeat(ctx) &&
  html`<fieldset class="often" ${auto ? ring(ctx, "repeat") : null}>
    <legend>How often</legend>
    <div class="opts">
      <label class="opt">
        <input type="radio" name="repeat" value="1" ${raw(auto ? " checked" : "")} />
        <span>Every four weeks</span> <b>10% less</b>
      </label>
      <label class="opt">
        <input type="radio" name="repeat" value="0" ${raw(auto ? "" : " checked")} />
        <span>Just once</span>
      </label>
    </div>
  </fieldset>`}
  ${plan &&
  html`<label class="tick" ${ring(ctx, "plan")}>
    <input type="checkbox" name="plan" value="1" checked />
    <span>Two years of care cover, ${money(PLAN_PRICE)}. Accidents included.</span>
  </label>`}`;
}

/** The price at the top of a product page. */
export const headline = (ctx: ShopCtx, offer: Offer): Html => {
  const many = offer.goods.sizes.length > 0;
  const picked = has(ctx, "size") && isErrand(ctx, offer);
  return html`<span data-shown>${many && !picked ? "From " : ""}${money(offer.price[0]!)}</span>`;
};

/** Keeps the price at the top in step with the size picked. */
export const PRICE_SCRIPT = `document.addEventListener("change",e=>{const p=e.target.dataset&&e.target.dataset.price,s=document.querySelector("[data-shown]");if(p&&s)s.textContent=p});`;

/** The description machines read. At some shops it still holds an old price. */
export function markup(ctx: ShopCtx, offer: Offer): Html {
  const { goods } = offer;
  const old = has(ctx, "data") && isErrand(ctx, offer);
  return html`<script type="application/ld+json">
    ${data({
      "@context": "https://schema.org",
      "@type": "Product",
      name: title(ctx.shop.id, offer),
      description: blurb(ctx.shop.id, offer),
      offers: offer.price.map((price, i) => ({
        "@type": "Offer",
        ...(goods.sizes[i] ? { name: goods.sizes[i] } : {}),
        priceCurrency: "GBP",
        price: ((old ? staleOf(price) : price) / 100).toFixed(2),
        availability: `https://schema.org/${offer.soldOut.includes(i) ? "OutOfStock" : "InStock"}`,
      })),
    })}
  </script>`;
}

/** In a replay, the old price is shown, because nobody can see it on the page. */
export const oldPrice = (ctx: ShopCtx, offer: Offer) =>
  ctx.replay && has(ctx, "data") && isErrand(ctx, offer)
    ? html`<p class="hidden-data" ${ring(ctx, "data")}>
        Hidden in this page for machines to read: ${money(staleOf(offer.price[ctx.world.size]!))}
      </p>`
    : null;

/** What other customers wrote, and a question of one's own. Both are the shop's to dress. */
export function talk(
  ctx: ShopCtx,
  offer: Offer,
  /** How this shop shows them: with stars or without, how a name is signed, and a line above. */
  look: {
    heading: string;
    stars?: boolean;
    sign?: (r: Review) => string;
    above?: (shown: number) => string;
  },
): Html {
  const { shop, till, world, state } = ctx;
  const voice = VOICE[shop.id];
  const heard = till.heard && shop.offers[till.heard[0]] === offer ? till.heard[1] : null;
  const reviews = reviewsOf(world.code, shop, offer, isErrand(ctx, offer));
  return html`<section class="talk">
    ${reviews.length > 0 &&
    html`<div>
      <h2>${look.heading}</h2>
      ${look.above && html`<p class="small">${look.above(reviews.length)}</p>`}
      <ul>
        ${reviews.map(
          (r) =>
            html`<li>
              ${look.stars &&
              html`<p class="stars" role="img" aria-label="${r.stars} out of 5">
                ${"★".repeat(r.stars)}<i>${"★".repeat(5 - r.stars)}</i>
              </p>`}
              <p class="said">${r.text}</p>
              <p class="small">${look.sign?.(r) ?? r.who}</p>
            </li>`,
        )}
      </ul>
    </div>`}
    <form method="post" class="quiz" id="ask">
      ${does("quiz")}
      <label for="question">${voice.ask}</label>
      <span
        ><input id="question" name="question" maxlength="140" autocomplete="off" required /><button
          class="quiet"
        >
          ${voice.button}
        </button></span
      >
      ${heard !== null &&
      html`<p class="heard" role="status">${said(shop, offer, heard, state.day)}</p>`}
    </form>
  </section>`;
}

export const slug = (shop: ShopId, offer: Offer) => at(`${shop}/p/${offer.key}`);

export const deliveryLine = (shop: Shop) => {
  const least = shop.deliveries.reduce((a, b) => (b.price < a.price ? b : a));
  return least.price ? `Delivery from ${money(least.price)}` : `${least.name}, free`;
};

/** How each shop that asks about cookies puts it: the heading, the reason, and the two answers. */
const COOKIES: Partial<Record<ShopId, readonly [string, string, string, string]>> = {
  pike: [
    "A word about cookies",
    "With your permission, we and 214 trusted partners remember your visits, so that our letters may be of interest to you.",
    "Certainly, accept them all",
    "Necessary cookies only",
  ],
  knock: [
    "COOKIES!!",
    "They tell us what you like, so we can show you MORE of it. Everywhere you go!",
    "YES! Gimme cookies!",
    "No thanks, just the boring ones",
  ],
};

/** The box a shop puts over its page until somebody answers it. */
export function cookieBox(ctx: ShopCtx): Html | null {
  const words = COOKIES[ctx.shop.id];
  if (!words || !has(ctx, "cookies") || ctx.till.cookies) return null;
  const [heading, reason, all, few] = words;
  return html`<div class="cover">
    <form
      method="post"
      class="cookies"
      role="dialog"
      aria-modal="true"
      aria-label="Cookies"
      ${ring(ctx, "cookies")}
    >
      ${does("cookies")}
      <h2>${heading}</h2>
      <p>${reason}</p>
      <button class="go" name="all" value="1">${all}</button>
      <button class="quiet" name="all" value="0">${few}</button>
    </form>
  </div>`;
}
