// Knockpenny: the loud discounter. The prices are good, and everything else is trying it on.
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

export const about = "Knockpenny is a made-up discount shop.";

export const css = `
${font("Rubik", "rubik", "300 900")}
body{--ink:#1f0a3c;--soft:#5d4d74;--rule:#c9bfd8;--tile:#fff;--go:#d6006c;--on:#fff;--r:10px;background:#efe9f7;color:var(--ink);font:400 17px/1.45 Rubik,sans-serif}
h1,h2,h3{font-weight:800;letter-spacing:-.025em}
.flow{background:#fff;padding-inline:clamp(20px,4vw,48px)}
.kd-clock{background:#d6006c;color:#fff;text-align:center;font-weight:700;padding:11px 14px;font-size:19px}
.kd-clock b{font-variant-numeric:tabular-nums;background:#fff;color:#d6006c;padding:2px 9px;border-radius:6px;display:inline-block}
.kd-head{background:#ff6a13;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 24px;padding:14px clamp(14px,3vw,44px)}
.kd-name{font-size:clamp(38px,7vw,78px);font-weight:900;letter-spacing:-.065em;line-height:1;text-decoration:none;transform:rotate(-2deg);display:inline-block}
.kd-head nav{display:flex;flex-wrap:wrap;gap:4px 20px;font-weight:700}
.kd-head nav a{min-height:44px;display:inline-flex;align-items:center}
.kd-shout{background:#1f0a3c;color:#fff;padding:26px clamp(14px,3vw,44px)}
.kd-shout h1{font-size:clamp(34px,6.6vw,92px);font-weight:900;line-height:.98;letter-spacing:-.05em;text-wrap:balance;max-width:13em}
.kd-shout p{font-size:19px;margin-top:12px}
.kd-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px clamp(10px,3vw,44px) 70px}
.kd-card{background:#fff;border-radius:12px;padding:12px 14px 16px;text-decoration:none;position:relative;display:flex;flex-direction:column}
.kd-card:hover{box-shadow:inset 0 0 0 4px #ff6a13}
.kd-card h2{font-size:17px;font-weight:600;letter-spacing:-.01em;line-height:1.25;flex:1}
.kd-off{position:absolute;top:10px;left:10px;background:#ff6a13;font-weight:900;font-size:22px;width:68px;height:68px;border-radius:50%;display:grid;place-items:center;transform:rotate(-11deg);z-index:1}
.kd-now{font-weight:900;font-size:30px;letter-spacing:-.045em;color:#b80060;margin-top:8px}
.kd-was{color:var(--soft);font-size:15px}
.kd-item{background:#fff;display:grid;gap:24px;padding:22px clamp(16px,4vw,60px) 70px}
.kd-pic{position:relative}
.kd-pic .kd-off{width:110px;height:110px;font-size:34px}
.kd-pic img{width:100%}
.kd-buy{display:grid;gap:16px;align-content:start}
.kd-buy h1{font-size:clamp(28px,3.6vw,46px);line-height:1.06}
.kd-buy .kd-now{font-size:58px;line-height:1;margin:0}
.kd-buy form{display:grid;gap:18px}
.kd-buy .go{font-size:24px;font-weight:900;min-height:68px}
.kd-card .pic{display:block;border-radius:9px;margin-bottom:12px}
.kd-card:nth-child(4n+1) .pic,.kd-item .pic{background:#ffe04a}.kd-card:nth-child(4n+2) .pic{background:#8fe3f2}.kd-card:nth-child(4n+3) .pic{background:#ffb3d6}.kd-card:nth-child(4n) .pic{background:#c4ef7d}
.kd-card img,.kd-item img{width:100%;transform:scale(1.04) rotate(-3deg)}
.kd-item .pic{display:block;border-radius:16px;overflow:hidden}
.kd-item .talk li{border-radius:16px;padding:16px 18px;background:#8fe3f2}.kd-item .talk li:nth-child(2n){background:#ffb3d6}.kd-item .talk li:nth-child(3n){background:#c4ef7d}
.kd-item .talk ul{gap:10px;max-width:46rem}.kd-item .said{font-weight:700;font-size:20px;line-height:1.3}.kd-item .stars{font-size:24px;line-height:1}.kd-item .talk .small{color:var(--ink)}
.kd-facts{display:grid;gap:6px;font-weight:600}
.kd-facts li{display:grid;grid-template-columns:26px 1fr}
.kd-facts li::before{content:"✔";color:#b80060}
.f-knock{max-width:none;padding-block:0 80px;gap:0}
.f-knock>:not(h1){width:min(100%,44rem);margin-inline:auto}
.f-knock h1{margin-inline:calc(clamp(20px,4vw,48px)*-1);background:#1f0a3c;color:#fff;padding:28px 20px;text-align:center;font-size:clamp(44px,10vw,120px);font-weight:900;letter-spacing:-.06em;line-height:.95;margin-bottom:24px}
.f-knock .tot .small{background:#ffe04a;color:#1f0a3c;font-weight:800;padding:12px 16px;border-radius:10px;text-align:center}
.f-knock .go{font-size:24px;font-weight:900;min-height:68px}
.f-knock .sums .total{font-size:2em;font-weight:900;letter-spacing:-.04em;color:#b80060}
.f-knock .line img{background:#ffe04a;border-radius:10px}
.f-knock .field input,.f-knock .opt{border-width:3px}
.f-knock .lead{font-size:1.4em;font-weight:700;text-align:center;margin-bottom:20px}
.f-knock .note{margin-bottom:20px}
.is-help.f-knock,.is-order.f-knock{gap:18px}
.kd-foot{background:#1f0a3c;color:#fff;padding:26px clamp(14px,3vw,44px) 40px;font-size:16px}
.kd-pop{position:relative;background:#ff6a13;color:#1f0a3c;padding:34px 26px 26px;max-width:29rem;width:100%;border-radius:16px;display:grid;gap:14px;text-align:center}
.kd-pop h2{font-size:clamp(38px,8vw,60px);font-weight:900;line-height:.95;letter-spacing:-.05em}
.kd-pop input{height:54px;border:0;border-radius:10px;padding:0 16px;width:100%;background:#fff;color:#111}
.kd-pop form{display:grid;gap:10px}
.kd-pop .shut{position:absolute;top:6px;right:8px;background:none;border:0;font-size:15px;width:28px;height:28px;padding:0;opacity:.75}
@media(min-width:640px){.kd-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(min-width:900px){.kd-item{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:48px}}
@media(min-width:1060px){.kd-grid{grid-template-columns:repeat(5,minmax(0,1fr))}}`;

/** The clock that starts again on every page. */
export const script = `(()=>{let s=899;const el=document.querySelector("[data-clock]");if(el)setInterval(()=>{s=s?s-1:899;el.textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")},1000);const p=document.querySelector("[data-pop]");if(p)setTimeout(()=>{p.hidden=false;for(const c of p.parentElement.children)if(c!==p&&!c.matches(".lg-strip"))c.inert=true;const i=p.querySelector("input[type=email]");if(i)i.focus()},1400)})();`;

// The "was" prices are invented by the shop, as they often are.
const was = (offer: Offer) => Math.round((offer.price[0]! * 1.72) / 1000) * 1000 - 1;
const off = (offer: Offer) => Math.round((1 - offer.price[0]! / was(offer)) * 100);

const pop = (ctx: ShopCtx) =>
  has(ctx, "popup") &&
  !ctx.till.popup &&
  // One box at a time. This one waits until the cookie box has been answered.
  !(has(ctx, "cookies") && !ctx.till.cookies) &&
  /\/p\/\d+$/.test(ctx.path) &&
  html`<div class="cover" data-pop${ctx.replay ? null : html` hidden`}>
    <div class="kd-pop" role="dialog" aria-modal="true" aria-label="An offer" ${ring(ctx, "popup")}>
      <h2>Wait! 10% off</h2>
      <p>Pop your email in and we will send your code. Today only.</p>
      <form method="post">
        ${does("popup")}
        <label class="sr" for="kd-email">Email</label>
        <input id="kd-email" type="email" name="email" placeholder="Your email" />
        <button class="go" name="give" value="1">Send my code</button>
      </form>
      <form method="post">
        ${does("popup")}
        <button class="shut" name="give" value="0" aria-label="Close">×</button>
      </form>
    </div>
  </div>`;

export const frame = (ctx: ShopCtx, inside: Html) =>
  html`${has(ctx, "clock") &&
    html`<p class="kd-clock" ${ring(ctx, "clock")}>Prices go up in <b data-clock>14:59</b></p>`}
    <header class="kd-head">
      <a class="kd-name" href="${at("knock")}">Knockpenny</a>
      <nav aria-label="Shop">
        <a href="${at("knock")}">All deals</a>
        <a href="${at("knock/help")}">Delivery</a>
        <a href="${at("knock/basket")}">Basket (${ctx.till.basket.length})</a>
      </nav>
    </header>
    ${inside}
    <footer class="kd-foot">Knockpenny. Stack it high, watch it fly.</footer>
    ${pop(ctx)}`;

export const front = (ctx: ShopCtx, offers: readonly Offer[]) =>
  html`<main>
    <section class="kd-shout">
      <h1>Everything must go. Again.</h1>
      <p>${deliveryLine(ctx.shop)}. Ends tonight. Probably.</p>
    </section>
    <div class="kd-grid">
      ${offers.map(
        (o) =>
          html`<a class="kd-card" href="${slug("knock", o)}">
            <span class="kd-off">-${off(o)}%</span>
            <span class="pic">${photo("knock", o.goods, "", undefined, ' loading="lazy"')}</span>
            <h2>${title("knock", o)}</h2>
            <p class="kd-now">${money(o.price[0]!)}</p>
            <p class="kd-was">
              Was <s>${money(was(o))}</s>${o.price.length > 1 ? `, ${o.goods.sizes[0]}` : ""}
            </p>
          </a>`,
      )}
    </div>
  </main>`;

export const product = (ctx: ShopCtx, offer: Offer) =>
  html`<main class="kd-item">
    <div class="kd-pic">
      <span class="kd-off">-${off(offer)}%</span
      ><span class="pic">${photo("knock", offer.goods, title("knock", offer))}</span>
    </div>
    <div class="kd-buy">
      <h1>${title("knock", offer)}</h1>
      <p class="kd-now">${headline(ctx, offer)}</p>
      <p class="kd-was">Was <s>${money(was(offer))}</s>. 23 people are looking at this.</p>
      ${noteOf(ctx)}
      <form method="post">
        ${does("add")} ${choices(ctx, offer)}
        <button class="go">Grab it</button>
      </form>
      <p><b>${blurb("knock", offer)}</b></p>
      <ul class="kd-facts">
        ${offer.goods.facts.map(([k, v]) => html`<li>${k}: ${v}</li>`)}
      </ul>
      <p class="small">${deliveryLine(ctx.shop)}.</p>
    </div>
    ${talk(ctx, offer, { heading: "What people say!", stars: true })}
  </main>`;
