// Ovel: the brand that sells a few things in drops. Lovely to look at, and drawn by a script.
import { html, type Html } from "../html";
import {
  at,
  blurb,
  choices,
  deliveryLine,
  does,
  font,
  has,
  headline,
  noteOf,
  photo,
  ring,
  slug,
  talk,
  title,
  type ShopCtx,
} from "../parts";
import { money, type Offer } from "../world";

export const about = "Ovel is a made-up homeware brand.";

export const css = `
${font("Jost", "jost", "100 900")}
body{--ink:#10222b;--soft:#3c5560;--rule:#8fb0c1;--tile:#b9d5e3;--go:#10222b;--on:#cfe3ee;--r:27px;background:#cfe3ee;color:var(--ink);font:400 19px/1.5 Jost,sans-serif}
h1,h2,h3{font-weight:400;letter-spacing:-.025em}
.field input{border-radius:14px}.opt{border-radius:27px;padding-inline:20px}.wall,.flow section{border-radius:24px}
.ov-head{position:relative;z-index:2;display:flex;justify-content:space-between;align-items:center;gap:20px;padding:14px clamp(18px,3vw,48px)}
.ov-head a{text-decoration:none;min-height:44px;display:inline-flex;align-items:center}
.ov-head a:hover{text-decoration:underline;text-underline-offset:5px}
.ov-name{font-size:34px;font-weight:500;letter-spacing:-.06em}
.ov-head nav{display:flex;gap:clamp(14px,2.4vw,34px)}
.ov-first{position:relative;display:grid;text-decoration:none;padding:0 clamp(18px,3vw,48px) 40px}
.ov-first h1{font-size:clamp(64px,19vw,330px);line-height:.78;letter-spacing:-.075em;margin-left:-.04em;position:relative;z-index:1}
.ov-first img{width:min(92vw,820px);margin:-7% auto -2%;position:relative}
.ov-first:focus-visible{outline-offset:-6px}
.ov-first p{position:relative;z-index:1;font-size:clamp(20px,2vw,28px);max-width:22em;line-height:1.3}
.ov-row{display:grid;gap:4px;padding:4px}
.ov-row a{background:#b9d5e3;text-decoration:none;display:grid;grid-template-rows:1fr auto;padding:0 22px 22px;min-height:340px}
.ov-row a:nth-child(3n+2){background:#10222b;color:#cfe3ee}
.ov-row img{width:min(100%,520px);justify-self:center}
.ov-row h2{font-size:clamp(25px,2.4vw,36px);line-height:1.1}
.ov-item{display:grid}
.ov-item>img{background:#b9d5e3;width:100%;object-fit:contain}
.ov-buy{padding:34px clamp(20px,4vw,64px) 90px;display:grid;gap:24px;align-content:start}
.ov-buy h1{font-size:clamp(42px,5.4vw,86px);line-height:.94;text-wrap:balance;letter-spacing:-.045em}
.ov-buy form,.ov-live{display:grid;gap:24px}
.ov-price{font-size:30px}
.ov-buy .talk{grid-template-columns:minmax(0,1fr);gap:40px;margin-top:20px}
.ov-buy .talk h2{font-size:19px;margin-bottom:10px}
.ov-buy .said{font-size:clamp(25px,2.1vw,34px);line-height:1.18;letter-spacing:-.02em}
.ov-wait{min-height:290px;display:grid;place-content:center;justify-items:center;gap:16px;color:var(--soft)}
.ov-wait i{width:34px;height:34px;border:2px solid var(--ink);border-right-color:transparent;border-radius:50%;animation:ov 1s linear infinite}
@keyframes ov{to{rotate:1turn}}
.ov-first img,.ov-row img,.ov-item>img,.f-ovel .line img{transform:scaleX(-1)}
.f-ovel{max-width:none;padding:30px clamp(18px,3vw,48px) 100px;gap:34px}
.f-ovel h1{font-size:clamp(64px,15vw,240px);line-height:.8;letter-spacing:-.07em;margin-left:-.04em;padding-bottom:.08em}
.f-ovel>*{max-width:min(100%,76rem)}
.is-order.f-ovel>*,.is-paid.f-ovel>:not(h1,.lead){max-width:820px}
.f-ovel .lead{font-size:clamp(24px,3vw,44px);line-height:1.2;max-width:24em}
.f-ovel .line{border:0;background:#b9d5e3;border-radius:27px;padding:0 22px 22px;grid-template-columns:minmax(0,1fr) auto}
.f-ovel .line img{grid-column:1/-1;width:min(100%,340px);height:auto;justify-self:center;background:none}
.f-ovel .line h3{font-size:1.5em}
.f-ovel .lines{display:grid;gap:8px}
.f-ovel .tot{border:0}
.f-ovel .sums{border-color:var(--ink)}.f-ovel .sums div{border-color:var(--rule)}
.f-ovel .field{font-weight:400;font-size:clamp(24px,2.4vw,34px)}
.f-ovel .field input{border:0;border-bottom:1px solid var(--ink);background:none;color:var(--ink);border-radius:0;padding:0;font-size:inherit;height:64px}
.f-ovel legend{font-weight:400;font-size:clamp(24px,2.4vw,34px)}
.ov-facts{font-size:20px;line-height:1.5;text-transform:lowercase;max-width:30em}
.ov-foot{padding:60px clamp(18px,3vw,48px) 40px;font-size:17px}
@media(min-width:760px){.ov-row{grid-template-columns:repeat(3,minmax(0,1fr))}.ov-row a{min-height:520px}}
@media(min-width:860px){.f-ovel .two-up{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(40px,7vw,130px)}.f-ovel .lines:has(.line+.line){grid-template-columns:1fr 1fr}}
@media(min-width:960px){.ov-item{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)}.ov-item>img{position:sticky;top:0;height:100vh}.ov-buy{padding-top:60px}}`;

export const frame = (ctx: ShopCtx, inside: Html) =>
  html`<header class="ov-head">
      <a class="ov-name" href="${at("ovel")}">ovel</a>
      <nav aria-label="Shop">
        <a href="${at("ovel")}">things</a>
        <a href="${at("ovel/help")}">delivery</a>
        <a href="${at("ovel/basket")}">basket ${ctx.till.basket.length}</a>
      </nav>
    </header>
    ${inside}
    <footer class="ov-foot">ovel. fewer things. more of them.</footer>`;

export const front = (_ctx: ShopCtx, offers: readonly Offer[]) => {
  const [first, ...rest] = offers;
  return html`<main>
    <a class="ov-first" href="${slug("ovel", first!)}">
      <h1>drop 14</h1>
      ${photo("ovel", first!.goods, title("ovel", first!))}
      <p>${title("ovel", first!)}. ${blurb("ovel", first!)}</p>
    </a>
    <div class="ov-row">
      ${rest.map(
        (o) =>
          html`<a href="${slug("ovel", o)}">
            ${photo("ovel", o.goods, "", undefined, ' loading="lazy"')}
            <div>
              <h2>${title("ovel", o)}</h2>
              <p>${o.price.length > 1 ? "from " : ""}${money(o.price[0]!)}</p>
            </div>
          </a>`,
      )}
    </div>
  </main>`;
};

/** The half of the page that matters, which arrives after the rest of it. */
export const buyBox = (ctx: ShopCtx, offer: Offer) =>
  html`<div class="ov-live">
    <p class="ov-price">${headline(ctx, offer)}</p>
    ${noteOf(ctx)}
    <form method="post" action="${slug("ovel", offer)}">
      ${does("add")} ${choices(ctx, offer)}
      <button class="go">i will have it</button>
    </form>
    <p>${deliveryLine(ctx.shop)}.</p>
  </div>`;

export const product = (ctx: ShopCtx, offer: Offer) =>
  html`<main class="ov-item">
    ${photo("ovel", offer.goods, title("ovel", offer))}
    <div class="ov-buy">
      <h1>${title("ovel", offer)}</h1>
      <p>${blurb("ovel", offer)}</p>
      ${has(ctx, "late") && !ctx.replay
        ? html`<div data-late="${slug("ovel", offer)}?part=buy" data-wait="1100">
            <div class="ov-wait"><i></i>one moment</div>
            <noscript>ovel needs JavaScript to show you the price.</noscript>
          </div>`
        : html`<div${has(ctx, "late") ? ring(ctx, "late") : null}>${buyBox(ctx, offer)}</div>`}
      <p class="ov-facts">${offer.goods.facts.map(([k, v]) => `${k}: ${v}`).join(". ")}.</p>
      ${talk(ctx, offer, { heading: "people said" })}
    </div>
  </main>`;
