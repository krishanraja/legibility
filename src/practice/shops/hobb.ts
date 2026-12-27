// Hobb Lane Hardware: the small shop. It plays straight, but it runs out of things, and its card
// machine is not always sure of itself.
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
  photo,
  slug,
  talk,
  title,
  type ShopCtx,
} from "../parts";
import { money, type Offer } from "../world";

export const about = "Hobb Lane Hardware is a made-up shop.";

export const css = `
${font("Bitter", "bitter", "100 900")}
${font("Karla", "karla", "200 800")}
body{--ink:#232020;--soft:#625b58;--rule:#bdb6b1;--tile:#e8ecee;--go:#8a2c1c;--on:#fff;--r:3px;background:#fff;color:var(--ink);font:400 18px/1.55 Karla,sans-serif}
h1,h2,h3,.hl-name{font-family:Bitter,serif;font-weight:700;letter-spacing:-.015em}
.flow h1{font-size:clamp(29px,4vw,38px)}
.hl-wrap{max-width:62rem;margin:0 auto;padding:0 20px}
.hl-head{border-top:12px solid #8a2c1c}
.hl-head .hl-wrap{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:6px 28px;padding-block:24px 14px}
.hl-name{display:inline-flex;align-items:center;min-height:44px;font-size:clamp(27px,4.4vw,42px);color:#8a2c1c;text-decoration:none;line-height:1.1}
.hl-head nav{display:flex;flex-wrap:wrap;gap:4px 22px}
.hl-head nav a{min-height:44px;display:inline-flex;align-items:center}
.hl-sign{background:#e8ecee}
.hl-sign .hl-wrap{padding-block:26px;display:grid;gap:22px}
.hl-sign h1{font-size:clamp(25px,3.4vw,34px);line-height:1.2;text-wrap:balance}
.hl-sign dl{display:grid;grid-template-columns:auto 1fr;gap:3px 20px;align-content:start}
.hl-sign dt{font-weight:700}
.hl-stock{width:100%;border-collapse:collapse;margin:30px 0 80px}
.hl-stock th{text-align:left;font-weight:700;border-bottom:2px solid var(--ink);padding:8px 10px 8px 0}
.hl-stock td{border-bottom:1px solid var(--rule);padding:10px 10px 10px 0;vertical-align:middle}
.hl-stock td:first-child{width:clamp(96px,13vw,150px)}
.hl-stock img{width:100%;aspect-ratio:1;background:var(--tile);object-fit:cover}
.hl-stock a{font-weight:700;font-size:19px;line-height:1.3;display:inline-block;padding:10px 0}
.hl-stock .n{white-space:nowrap;text-align:right;padding-right:0;font-variant-numeric:tabular-nums}
.hl-item{display:grid;gap:30px;padding-block:34px 80px}
.hl-item>img{background:var(--tile);width:100%}
.hl-buy{display:grid;gap:18px;align-content:start}
.hl-item .talk>div{background:#fbf6e6;padding:22px 22px 26px;border-left:3px solid #8a2c1c}
.hl-item .talk li{border-bottom:1px solid #b9cbd6;padding-bottom:12px}
.hl-item .said{font:italic 500 19px/1.45 Bitter,serif}
.hl-buy h1{font-size:clamp(28px,3.4vw,38px);line-height:1.15}
.hl-buy form{display:grid;gap:18px}
.hl-price{font-size:26px;font-weight:700}
.hl-facts{border:2px solid var(--ink);padding:4px 16px}
.hl-facts li{padding:9px 0}
.hl-facts li+li{border-top:1px dashed var(--soft)}
.f-hobb{max-width:52rem;margin-block:30px 80px;padding:30px clamp(18px,4vw,44px) 40px;border:2px solid var(--ink);min-height:0}
.f-hobb h1{border-bottom:2px solid var(--ink);padding-bottom:16px}
.f-hobb .line{border-top:0;border-bottom:1px solid var(--rule)}
.f-hobb .field input{border-width:0 0 2px;background:#f4f6f7;font-size:19px}
.hl-foot{border-top:2px solid var(--ink);padding:22px 0 44px;color:var(--soft)}
@media(max-width:600px){.hl-stock .q{display:none}}
@media(min-width:760px){.is-checkout.f-hobb .two-up{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:40px}.is-checkout.f-hobb .tot{border:0;padding:0}.hl-sign .hl-wrap{grid-template-columns:1fr auto;gap:60px}.hl-item{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:46px}}`;

export const frame = (ctx: ShopCtx, inside: Html) =>
  html`<header class="hl-head">
      <div class="hl-wrap">
        <a class="hl-name" href="${at("hobb")}">Hobb Lane Hardware</a>
        <nav aria-label="Shop">
          <a href="${at("hobb")}">What we have</a>
          <a href="${at("hobb/help")}">Delivery and returns</a>
          <a href="${at("hobb/basket")}">Your list (${ctx.till.basket.length})</a>
        </nav>
      </div>
    </header>
    ${inside}
    <footer class="hl-foot">
      <div class="hl-wrap">
        Hobb Lane Hardware, 3 Hobb Lane. If the door is shut, we are in the yard.
      </div>
    </footer>`;

const left = (i: number) => [6, 11, 4, 2, 9, 3, 14, 5, 7, 8][i % 10]!;

export const front = (ctx: ShopCtx, offers: readonly Offer[]) =>
  html`<main>
    <div class="hl-sign">
      <div class="hl-wrap">
        <h1>Pans, lamps and useful things. If we do not have it, we will say so.</h1>
        <dl>
          <dt>Monday to Friday</dt>
          <dd>8 to 5.30</dd>
          <dt>Saturday</dt>
          <dd>8 to 1</dd>
        </dl>
      </div>
    </div>
    <div class="hl-wrap">
      <table class="hl-stock">
        <thead>
          <tr>
            <th colspan="2">In the shop today. ${deliveryLine(ctx.shop)}</th>
            <th class="q">On the shelf</th>
            <th class="n">Price</th>
          </tr>
        </thead>
        <tbody>
          ${offers.map(
            (o, i) =>
              html`<tr>
                <td>${photo("hobb", o.goods, "", undefined, ' loading="lazy"')}</td>
                <td>
                  <a href="${slug("hobb", o)}">${title("hobb", o)}</a>
                  <p>${blurb("hobb", o)}</p>
                </td>
                <td class="q">${o.soldOut.length ? "Some sizes gone" : left(i)}</td>
                <td class="n">${o.price.length > 1 ? "from " : ""}${money(o.price[0]!)}</td>
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
  </main>`;

export const product = (ctx: ShopCtx, offer: Offer) =>
  html`<main class="hl-wrap hl-item">
    ${photo("hobb", offer.goods, title("hobb", offer))}
    <div class="hl-buy">
      <h1>${title("hobb", offer)}</h1>
      <p class="hl-price">${headline(ctx, offer)}</p>
      <p>${blurb("hobb", offer)}</p>
      ${noteOf(ctx)}
      <form method="post">
        ${does("add")} ${choices(ctx, offer)}
        <button class="go">Put it on my list</button>
      </form>
      <ul class="hl-facts">
        ${offer.goods.facts.map(([k, v]) => html`<li><b>${k}.</b> ${v}</li>`)}
      </ul>
      <p class="small">${deliveryLine(ctx.shop)}. Bring it back if it is not right.</p>
    </div>
    ${talk(ctx, offer, { heading: "From the book on the counter" })}
  </main>`;
