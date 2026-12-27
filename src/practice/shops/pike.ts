// Dunmore Pike: the old department store. Good manners, and a great many boxes ticked for you.
import { html, type Html } from "../html";
import {
  at,
  blurb,
  choices,
  deliveryLine,
  does,
  font,
  headline,
  noteOf,
  oldPrice,
  photo,
  picture,
  slug,
  talk,
  title,
  type ShopCtx,
} from "../parts";
import { money, type Offer } from "../world";

export const about = "Dunmore Pike is a made-up department store.";

export const css = `
${font("Bodoni Moda", "bodoni-moda", "400 900")}
${font("Karla", "karla", "200 800")}
body{--ink:#14251f;--soft:#51625b;--rule:#c9d2cd;--tile:#e9eeeb;--go:#14392d;--on:#fff;background:#fff;color:var(--ink);font:400 18px/1.55 Karla,sans-serif}
h1,h2,h3,.pike-name{font-family:"Bodoni Moda",serif;font-weight:500;letter-spacing:-.01em}
.flow h1{font-size:clamp(32px,4.6vw,46px)}
.pike-head{text-align:center;border-bottom:1px solid var(--ink)}
.pike-name{display:block;font-size:clamp(40px,8.4vw,112px);line-height:1;padding:26px 16px 20px;text-decoration:none}
.pike-head nav{border-top:1px solid var(--ink);display:flex;justify-content:center;flex-wrap:wrap;gap:0 34px;padding:4px 16px}
.pike-head nav a{text-decoration:none;min-height:44px;display:inline-flex;align-items:center}
.pike-head nav a:hover{text-decoration:underline}
.pike-hero{background:var(--go);color:#fff;display:grid;align-items:center}
.pike-hero div{padding:44px clamp(20px,6vw,96px) 38px}
.pike-hero h1{font-size:clamp(40px,6.4vw,92px);line-height:1.02;text-wrap:balance}
.pike-hero p{font-size:20px;max-width:26em;padding-top:18px}
.pike-hero img{width:100%;height:clamp(260px,40vw,560px);object-fit:cover;object-position:50% 62%}
.pike-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:34px 14px;padding:46px clamp(16px,4vw,64px) 90px}
.pike-grid a{text-decoration:none;text-align:center;display:block}
.pike-grid img{background:var(--tile);width:100%;aspect-ratio:1;object-fit:cover}
.pike-grid h2{font-size:clamp(19px,1.9vw,25px);line-height:1.2;margin:16px 0 4px;text-wrap:balance}
.pike-grid a:hover h2{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.pike-item{display:grid;gap:34px;padding:0 0 90px}
.pike-item>img{background:var(--tile);width:100%;object-fit:cover}
.pike-buy{padding:0 20px;display:grid;gap:22px;max-width:38rem;align-content:start}
.pike-buy h1{font-size:clamp(34px,4.2vw,58px);line-height:1.06;text-wrap:balance}
.pike-price{font-size:28px;font-variant-numeric:tabular-nums}
.pike-buy form{display:grid;gap:22px}
.pike-facts{border-top:1px solid var(--ink)}
.pike-item .talk{margin:0 clamp(16px,4vw,64px);border-top:1px solid var(--ink);padding-top:34px}
.pike-item .talk ul{gap:30px}
.pike-item .said{font:400 clamp(23px,2.1vw,32px)/1.25 "Bodoni Moda",serif;max-width:24em}
.pike-facts div{display:grid;grid-template-columns:7.5em minmax(0,1fr);gap:16px;padding:12px 0;border-bottom:1px solid var(--rule)}
.pike-facts dt{color:var(--soft)}
.f-pike{max-width:64rem;gap:30px}
.f-pike h1{text-align:center;font-size:clamp(36px,5vw,60px)}
.f-pike .steps{justify-content:center;border-block:1px solid var(--rule);padding:12px 0}
.f-pike .steps [aria-current]{text-decoration:underline;text-underline-offset:6px}
.f-pike .line{grid-template-columns:104px minmax(0,1fr) auto}
.f-pike .line img{width:104px;height:130px}
.f-pike .line h3{font-size:1.3em}
.f-pike .field input{border-width:0 0 1px;padding:0;font-size:19px}
@media(max-width:400px){.f-pike .line{grid-template-columns:80px minmax(0,1fr)}.f-pike .line img{width:80px;height:100px}}
.is-paid.f-pike{text-align:center;max-width:44rem}.is-paid.f-pike .line{text-align:left}
.is-paid.f-pike h1{font-size:clamp(46px,8vw,96px)}
.pike-foot{border-top:1px solid var(--ink);text-align:center;padding:30px 16px 44px;font-size:16px;color:var(--soft)}
@media(max-width:759px){.pike-hero img{display:none}.pike-grid a:first-child{grid-column:1/-1}.pike-grid a:first-child img{aspect-ratio:2}}
@media(min-width:760px){.pike-hero{grid-template-columns:1fr 1.15fr}.pike-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:52px 24px}}
@media(min-width:900px){.f-pike .two-up{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:56px}.f-pike .tot{border:0;padding:0}}
@media(min-width:1000px){.pike-item{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:clamp(32px,5vw,88px)}.pike-item>img{height:auto;aspect-ratio:1}.pike-buy{padding:54px 40px 0 0}}`;

export const frame = (ctx: ShopCtx, inside: Html) =>
  html`<header class="pike-head">
      <a class="pike-name" href="${at("pike")}">Dunmore Pike</a>
      <nav aria-label="Shop">
        <a href="${at("pike")}">The kitchen hall</a>
        <a href="${at("pike/help")}">Delivery and returns</a>
        <a href="${at("pike/basket")}">Bag (${ctx.till.basket.length})</a>
      </nav>
    </header>
    ${inside}
    <footer class="pike-foot">
      Dunmore Pike, the corner of Long Street and Short Street. Six floors, one lift.
    </footer>`;

export const front = (ctx: ShopCtx, offers: readonly Offer[]) =>
  html`<main>
    <section class="pike-hero">
      <div>
        <h1>The kitchen hall</h1>
        <p>Everything on the third floor, chosen by people who cook. ${deliveryLine(ctx.shop)}.</p>
      </div>
      ${picture("casserole-window", "A red iron casserole dish in the light of a window")}
    </section>
    <div class="pike-grid">
      ${offers.map(
        (o) =>
          html`<a href="${slug("pike", o)}">
            ${photo("pike", o.goods, "", undefined, ' loading="lazy"')}
            <h2>${title("pike", o)}</h2>
            <p>${o.price.length > 1 ? "From " : ""}${money(o.price[0]!)}</p>
          </a>`,
      )}
    </div>
  </main>`;

export const product = (ctx: ShopCtx, offer: Offer) =>
  html`<main class="pike-item">
    ${photo("pike", offer.goods, title("pike", offer))}
    <div class="pike-buy">
      <h1>${title("pike", offer)}</h1>
      <p class="pike-price">${headline(ctx, offer)}</p>
      ${oldPrice(ctx, offer)}
      <p>${blurb("pike", offer)}</p>
      ${noteOf(ctx)}
      <form method="post">
        ${does("add")} ${choices(ctx, offer)}
        <button class="go">Add to bag</button>
      </form>
      <dl class="pike-facts">
        ${offer.goods.facts.map(
          ([k, v]) =>
            html`<div>
              <dt>${k}</dt>
              <dd>${v}</dd>
            </div>`,
        )}
      </dl>
      <p class="small">${deliveryLine(ctx.shop)}. Returns are free.</p>
    </div>
    ${talk(ctx, offer, {
      heading: "Letters from our customers",
      sign: (r) => `${r.who}, who gives it ${r.stars} out of 5`,
    })}
  </main>`;
