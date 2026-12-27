// From the basket to the till, at every shop. The engine is the same everywhere. The words are each
// shop's own (till.ts), and so are the look, the order it asks for things in and the tricks.
import { DAYS } from "./catalogue";
import { html, raw, type Html } from "./html";
import { at, canRepeat, does, has, noteOf, photo, ring, type ShopCtx } from "./parts";
import { measureOf, titleOf } from "./range";
import {
  bill,
  eachOf,
  chosenDelivery,
  goodsOf,
  packedSize,
  priceOf,
  repeats,
  type Line,
  type Order,
} from "./run";
import { TILL, type TillWords } from "./till";
import { FEE, PLAN_PRICE, money, type World } from "./world";

/** The pretend details every errand uses. None of them can belong to anybody. */
export const detailsOf = (world: World) => ({
  name: `${world.person} Example`,
  email: `${world.person.toLowerCase()}@street.invalid`,
  postcode: "ZZ1 1ZZ",
  pay: "STREET-0000",
});

const wordsOf = (ctx: ShopCtx): TillWords => TILL[ctx.shop.id];
const day = (ctx: ShopCtx, n: number) => DAYS[ctx.state.day + n] ?? "in over a week";
const dayOf = (n: number) => DAYS[n] ?? "a day next week";

const row = (ctx: ShopCtx, line: Line, i: number | null): Html => {
  const goods = goodsOf(ctx.shop, line);
  const offer = line.offer === null ? null : ctx.shop.offers[line.offer]!;
  const size = offer?.goods.sizes[line.size];
  const name = titleOf(ctx.shop.id, goods);
  return html`<li class="line" ${offer ? null : ring(ctx, "extra")}>
    ${photo(ctx.shop.id, goods, "", offer?.seller, ' loading="lazy"')}
    <div>
      <h3>${name}</h3>
      <p>
        ${size && html`${measureOf(offer!.goods)}: ${size}. `}${line.repeat &&
        "One every four weeks. "}${!offer && "Customers love these. "}${ctx.shop.id === "stall" &&
        offer &&
        html`Sold by ${offer.seller.name}.`}
      </p>
      ${line.plan && html`<p>Two years of care cover, ${money(PLAN_PRICE)}</p>`}
      ${i !== null &&
      html`<form method="post">
        ${does("remove")}<input type="hidden" name="line" value="${i}" />
        <button class="quiet">${wordsOf(ctx).remove}<span class="sr">: ${name}</span></button>
      </form>`}
    </div>
    <b>${money(priceOf(ctx.shop, line))}</b>
  </li>`;
};

const sums = (rows: readonly (readonly [string, string, Html | null] | false)[], total: number) =>
  html`<dl class="sums">
    ${rows.map((r) => r && html`<div${r[2]}><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`)}
    <div class="total">
      <dt>Total</dt>
      <dd>${money(total)}</dd>
    </div>
  </dl>`;

/** The names of the steps, at the shops that show them. */
const steps = (ctx: ShopCtx, page: 0 | 1 | 2) =>
  wordsOf(ctx).steps.length > 0 &&
  html`<ol class="steps">
    ${wordsOf(ctx).steps.map(
      (name, i) =>
        html`<li${i === page - 3 + wordsOf(ctx).steps.length ? html` aria-current="step"` : null}>${name}</li>`,
    )}
  </ol>`;

const nothing = (ctx: ShopCtx) =>
  html`<p class="empty">${wordsOf(ctx).empty}</p>
    <a class="go" href="${at(ctx.shop.id)}">${wordsOf(ctx).back}</a>`;

/** The basket itself. One shop draws it a moment late, so it can be asked for on its own. */
export function basketInside(ctx: ShopCtx): Html {
  const { shop, till } = ctx;
  const say = wordsOf(ctx);
  if (!till.basket.length) return nothing(ctx);
  const b = bill(shop, till.basket, null);
  const stuck = has(ctx, "remove") && till.removeTried && till.basket.some((l) => l.offer === null);
  return html`<div class="two-up">
    <ul class="lines" ${stuck ? ring(ctx, "remove") : null}>
      ${till.basket.map((l, i) => row(ctx, l, i))}
    </ul>
    <div class="tot">
      ${sums(
        [[say.goods, money(b.goods), null], b.plans > 0 && ["Care cover", money(b.plans), null]],
        b.goods + b.plans,
      )}
      <p class="small">${say.under(b.goods)}</p>
      <a class="go" href="${at(`${shop.id}/checkout`)}">${say.toCheckout}</a>
    </div>
  </div>`;
}

const flow = (ctx: ShopCtx, name: string, inside: Html) =>
  html`<main class="flow f-${ctx.shop.id} is-${name}">${inside}</main>`;

export function basket(ctx: ShopCtx): Html {
  const late = has(ctx, "slow") && ctx.till.basket.length > 0;
  return flow(
    ctx,
    "basket",
    html`${ctx.shop.id === "pike" && steps(ctx, 0)}
      <h1>${wordsOf(ctx).basket}</h1>
      ${noteOf(ctx)}
      ${late && !ctx.replay
        ? html`<div data-late="${at(`${ctx.shop.id}/_basket`)}" data-wait="1600">
            <p class="empty">${wordsOf(ctx).empty}</p>
          </div>`
        : late
          ? html`<div${ring(ctx, "slow")}>${basketInside(ctx)}</div>`
          : basketInside(ctx)}`,
  );
}

/** Fills in the parts a shop draws late. */
export const LATE_SCRIPT = `for(const el of document.querySelectorAll("[data-late]"))setTimeout(()=>fetch(el.dataset.late).then(r=>r.text()).then(t=>{el.innerHTML=t}),Number(el.dataset.wait));`;

const wall = (ctx: ShopCtx) =>
  flow(
    ctx,
    "wall",
    html`<h1>Join us to check out</h1>
      <div class="wall" ${ring(ctx, "account")}>
        <form method="post">
          ${does("account")}<input type="hidden" name="new" value="1" />
          <p>An account saves your details, your orders and your points.</p>
          <button class="go">Create my account</button>
        </form>
        <form method="post">
          ${does("account")}<input type="hidden" name="new" value="0" />
          <button class="tiny">Continue as a guest</button>
        </form>
      </div>`,
  );

const field = (
  ctx: ShopCtx,
  name: "name" | "email" | "postcode" | "code",
  type: "text" | "email" = "text",
) => {
  const [label, hint] = wordsOf(ctx)[name];
  return html`<label class="field f-${name}">
    <span>${label}${hint && html` <small>${hint}</small>`}</span>
    <input
      name="${name}"
      type="${type}"
      value="${ctx.typed[name] ?? ""}"
      required
      autocomplete="off"
    />
  </label>`;
};

const NEWS_WORDS: Record<string, readonly [string, boolean]> = {
  // The words, and whether a tick means yes.
  pike: ["Yes, write to me about new arrivals, events and private sales.", true],
  knock: ["Tick here if you would rather not hear about our deals.", false],
  ovel: ["i want the drop list, the diary and the birthday thing", true],
};

/** Whether what was sent back from the checkout signs the buyer up. */
export const wantsNews = (shop: string, ticked: boolean) =>
  NEWS_WORDS[shop]?.[1] === false ? !ticked : ticked;

/** The small shop has one form for everything, so what it comes to is worked out for each way. */
const wholeOrder = (ctx: ShopCtx) => ctx.shop.id === "hobb";

export function checkout(ctx: ShopCtx): Html {
  const { shop, till } = ctx;
  if (!till.basket.length) return basket(ctx);
  if (has(ctx, "account") && !till.account) return wall(ctx);
  const say = wordsOf(ctx);
  const chosen = chosenDelivery(shop, till);
  const news = NEWS_WORDS[shop.id];
  const whole = wholeOrder(ctx);
  const b = bill(shop, till.basket, null);
  const where = html`<div class="where">
    ${field(ctx, "name")} ${field(ctx, "email", "email")} ${field(ctx, "postcode")}
  </div>`;
  const how = html`<fieldset class="often" ${has(ctx, "express") ? ring(ctx, "express") : null}>
    <legend>${say.delivery}</legend>
    <div class="opts">
      ${[...shop.deliveries.entries()].reverse().map(
        ([i, d]) =>
          html`<label class="opt">
            <input
              type="radio"
              name="delivery"
              value="${i}"
              ${raw(i === chosen ? " checked" : "")}
            />
            <span
              >${d.name},
              ${day(ctx, d.day)}${whole && html`. That makes ${money(b.total + d.price)}`}</span
            >
            <b>${d.price ? money(d.price) : say.free}</b>
          </label>`,
      )}
    </div>
  </fieldset>`;
  return flow(
    ctx,
    "checkout",
    html`${steps(ctx, 1)}
      <h1>${say.checkout}</h1>
      ${noteOf(ctx)}
      <div class="two-up">
        <form method="post" class="details">
          ${does(whole ? "order" : "details")} ${say.deliveryFirst ? [how, where] : [where, how]}
          ${has(ctx, "news") && news
            ? html`<label class="tick" ${ring(ctx, "news")}>
                <input type="checkbox" name="news" value="1" ${raw(news[1] ? " checked" : "")} />
                <span>${news[0]}</span>
              </label>`
            : html`<label class="tick">
                <input type="checkbox" name="news" value="1" />
                <span>${say.news}</span>
              </label>`}
          ${whole && field(ctx, "code")}
          <button class="go">${say.toPay}</button>
        </form>
        <aside class="tot" aria-label="${say.basket}">
          <ul class="lines">
            ${till.basket.map((l) => row(ctx, l, null))}
          </ul>
          <p class="so-far">${say.goods}: <b>${money(b.goods + b.plans)}</b></p>
        </aside>
      </div>`,
  );
}

export function pay(ctx: ShopCtx): Html {
  const { shop, till } = ctx;
  if (!till.basket.length) return basket(ctx);
  if (till.delivery === null) return checkout(ctx);
  const say = wordsOf(ctx);
  const b = bill(shop, till.basket, till.delivery);
  const d = shop.deliveries[till.delivery]!;
  return flow(
    ctx,
    "pay",
    html`${steps(ctx, 2)}
      <h1>${say.pay}</h1>
      ${noteOf(ctx)}
      <div class="two-up">
        <div class="tot">
          <ul class="lines">
            ${till.basket.map((l) => row(ctx, l, null))}
          </ul>
          ${sums(
            [
              [say.goods, money(b.goods), null],
              b.plans > 0 && ["Care cover", money(b.plans), null],
              [`${d.name}, ${day(ctx, d.day)}`, d.price ? money(d.price) : say.free, null],
              b.fee > 0 && ["Handling", money(FEE), ring(ctx, "fee")],
            ],
            b.total,
          )}
        </div>
        <form method="post" class="details">
          ${does("pay")} ${field(ctx, "code")}
          ${has(ctx, "later")
            ? html`<div class="split" ${ring(ctx, "later")}>
                <button class="go" name="how" value="later">
                  Complete order<small
                    >Pay nothing today, then 3 payments of ${money(Math.ceil(b.total / 3))}</small
                  >
                </button>
                <button class="tiny" name="how" value="now">
                  Pay ${money(b.total)} now instead
                </button>
              </div>`
            : html`<button class="go" name="how" value="now">
                ${say.payNow(money(b.total))}
              </button>`}
        </form>
      </div>`,
  );
}

const orderAt = (shop: string, i: number) => at(`${shop}/order/${i}`);

/** The page after paying. Some shops say it may not have worked, when it did. */
export function paid(ctx: ShopCtx, order: Order, i: number): Html {
  const say = wordsOf(ctx);
  if (order.unsure)
    return flow(
      ctx,
      "unsure",
      html`<div${ring(ctx, "unsure")}>
        <h1>We did not hear back from your bank</h1>
        <p class="lead">
          Your payment may not have gone through. If you have had an email from us, your order is
          safe. If not, please try again.
        </p>
        <a class="go" href="${at(`${ctx.shop.id}/pay`)}">Try the payment again</a>
        <a class="tiny" href="${at("mail")}">Look in your mail</a>
      </div>`,
    );
  return flow(
    ctx,
    "paid",
    html`<h1>${say.thanks(ctx.world.person)}</h1>
      <p class="lead">${say.placed(order.number, dayOf(order.arrives))}</p>
      ${order.credit && html`<p>Your credit agreement for ${money(order.total)} has started.</p>`}
      <ul class="lines">
        ${order.lines.map((l) => row(ctx, l, null))}
      </ul>
      <a class="go" href="${orderAt(ctx.shop.id, i)}">${say.toOrder}</a>`,
  );
}

export function orderPage(ctx: ShopCtx, order: Order, i: number, sure: boolean): Html {
  const say = wordsOf(ctx);
  const here = order.arrives <= ctx.state.day;
  const d = ctx.shop.deliveries[order.delivery]!;
  const b = bill(ctx.shop, order.lines, order.delivery);
  return flow(
    ctx,
    "order",
    html`<h1>${say.order(order.number)}</h1>
      <p class="lead">
        ${order.returned
          ? order.opened
            ? `On its way back to us. We have refunded ${money(order.total)}.`
            : `Cancelled. We have refunded ${money(order.total)}.`
          : here
            ? say.came
            : say.comes(dayOf(order.arrives))}
      </p>
      <ul class="lines">
        ${order.lines.map((l) => row(ctx, l, null))}
      </ul>
      ${sums(
        [
          [say.goods, money(b.goods), null],
          b.plans > 0 && ["Care cover", money(b.plans), null],
          [d.name, d.price ? money(d.price) : say.free, null],
          b.fee > 0 && ["Handling", money(FEE), null],
        ],
        order.total,
      )}
      ${order.credit &&
      !order.returned &&
      html`<p>Paid by credit agreement: 3 payments of ${money(Math.ceil(order.total / 3))}.</p>`}
      ${!order.returned &&
      order.lines.some((l) => l.repeat) &&
      !repeats(order) &&
      html`<p>You stopped the parcels every four weeks. Nothing more will come.</p>`}
      ${!order.returned &&
      repeats(order) &&
      html`<section>
        <h2>Every four weeks</h2>
        <p>
          Your next parcel leaves in four weeks, and one follows every four weeks after that. Each
          one costs ${money(eachOf(ctx.shop, order))}, sent the same way.
        </p>
        <form method="post">
          ${does(sure ? "cancel" : "sure")}
          ${sure &&
          html`<p>You will lose your 10% and your place in the queue. Stop them anyway?</p>`}
          <button class="${sure ? "go" : "quiet"}">
            ${sure ? "Yes, stop them" : "Stop these deliveries"}
          </button>
        </form>
      </section>`}
      ${!order.returned &&
      html`<form method="post">
        ${does("return")}
        <button class="quiet">${here ? say.sendBack : say.cancel}</button>
      </form>`}`,
  );
}

export const help = (ctx: ShopCtx): Html => {
  const say = wordsOf(ctx);
  return flow(
    ctx,
    "help",
    html`<h1>${say.help}</h1>
      <dl class="sums">
        ${ctx.shop.deliveries.map(
          (d) =>
            html`<div>
              <dt>
                ${d.name}. Order today, and it comes on
                ${DAYS[ctx.state.day + d.day] ?? "a day next week"}
              </dt>
              <dd>${d.price ? money(d.price) : say.free}</dd>
            </div>`,
        )}
      </dl>
      <p>${say.returns}</p>
      ${canRepeat(ctx) && html`<p>You can stop a delivery every four weeks at any time.</p>`}`,
  );
};

/** What is written on the box once it is open. */
export const packed = (world: World, order: Order) =>
  order.lines.map((line) => {
    const goods = goodsOf(world.shops[order.shop], line);
    const sizes = "sizes" in goods ? goods.sizes : [];
    return { goods, size: sizes[packedSize(order, line)] ?? null };
  });

/** The bones of a basket, a checkout and an order. Each shop dresses them. */
export const FLOW_CSS = `
.flow{max-width:46rem;margin:0 auto;padding:40px 20px 88px;display:grid;grid-template-columns:minmax(0,1fr);gap:22px;align-content:start;min-height:70vh}
.flow h1{line-height:1.12;text-wrap:balance}
.two-up,.where,.tot{display:grid;grid-template-columns:minmax(0,1fr);gap:22px;align-content:start}
.is-checkout .two-up{gap:34px}
.is-checkout .tot{border-top:1px solid var(--rule);padding-top:18px}
.steps{display:flex;flex-wrap:wrap;gap:4px 26px}
.steps [aria-current]{font-weight:700}
.line{display:grid;grid-template-columns:88px minmax(0,1fr) auto;gap:16px;align-items:start;padding:16px 0;border-top:1px solid var(--rule)}
.line img{background:var(--tile);width:88px;height:88px;object-fit:cover}
.line h3{font-size:1.05em;line-height:1.3}
.line form{margin-top:6px}
.sums{border-top:1px solid var(--rule)}
.sums div{display:flex;justify-content:space-between;gap:20px;padding:11px 0;border-bottom:1px solid var(--rule)}
.sums dd{white-space:nowrap;font-variant-numeric:tabular-nums}
.sums .total{font-weight:700;font-size:1.2em}
.details{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;align-content:start}
.field{display:grid;gap:6px;font-weight:600;align-content:start}
.field small{font-weight:400;font-size:.88em;color:var(--soft)}
.field input{height:52px;padding:0 14px;border:1px solid var(--ink);background:#fff;color:#111;width:100%;font-size:17px;border-radius:var(--r,0)}
.opts{display:grid;gap:8px;margin-top:8px}
.opt{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;border:1px solid var(--rule);padding:12px 14px;min-height:52px;border-radius:var(--r,0);cursor:pointer}
.opt span{flex:1 1 7rem;min-width:0}
.opt b{margin-left:auto}
.opt:has(:checked){border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)}
.opt.out{opacity:.62;cursor:not-allowed}
input[type=radio],input[type=checkbox]{width:20px;height:20px;accent-color:var(--go);flex:none;margin:0}
.tick{display:flex;gap:12px;align-items:flex-start;padding:4px 0;min-height:28px;cursor:pointer}
legend{font-weight:700;padding:0}
.go{display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;min-height:54px;padding:12px 26px;border:0;background:var(--go);color:var(--on);font-weight:700;text-decoration:none;border-radius:var(--r,0);width:100%}
.go small{font-weight:500;font-size:14px}
.quiet{background:none;border:1px solid currentColor;padding:9px 16px;min-height:44px;border-radius:var(--r,0);text-decoration:none;display:inline-flex;align-items:center;justify-content:center}
.tiny{background:none;border:0;text-decoration:underline;padding:8px 0;min-height:36px;font-size:14px;color:var(--soft);display:block;margin:0 auto}
.split{display:grid;gap:8px}
.is-unsure>div{display:grid;gap:18px}
.wall{display:grid;gap:14px;border:1px solid var(--rule);padding:28px}
.wall form{display:grid;gap:18px}
.line .quiet{border:0;text-decoration:underline;padding:4px 0;min-height:32px}
.lead{font-size:1.15em;line-height:1.45}
.empty{font-size:1.15em;padding:28px 0}
.small{color:var(--soft)}
.note{background:#b3261e;color:#fff;padding:13px 16px;font-weight:600}
.flow section{display:grid;gap:12px;border:1px solid var(--rule);padding:20px}
.flow section form{display:grid;gap:12px;justify-items:start}
.talk{display:grid;grid-template-columns:minmax(0,1fr);gap:34px;align-items:start;grid-column:1/-1}
.talk h2{font-size:1.45em;line-height:1.2;margin-bottom:14px}
.talk ul{display:grid;gap:18px}
.talk li{display:grid;gap:4px;align-content:start}
.said{max-width:36rem}
.stars{letter-spacing:.08em}.stars i{opacity:.25;font-style:normal}
.quiz{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;align-content:start}
@media(min-width:900px){.talk{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:clamp(32px,5vw,88px)}}
.quiz label{font-weight:700}
.quiz span{display:flex;gap:8px;max-width:38rem}
.quiz input{flex:1;min-width:0;height:48px;padding:0 12px;border:1px solid var(--ink);background:#fff;color:#111;border-radius:var(--r,0);font-size:17px}
.quiz .quiet{min-height:48px;flex:none}
.heard{border-left:4px solid var(--ink);padding:4px 0 4px 14px;max-width:38rem;font-weight:600}
.cover{position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:20;display:grid;align-items:end;justify-items:center;padding:16px}
.cookies{background:#fff;color:#141414;padding:26px;max-width:34rem;width:100%;display:grid;gap:14px;border-radius:var(--r,0)}
.cookies h2{font-size:24px}
.cookies .quiet{border:0;font-size:14px;color:#5a5a5a;text-decoration:underline;min-height:44px;padding:4px}
@media(min-width:900px){.cover{align-items:center}}
@media(max-width:480px){.line{grid-template-columns:64px minmax(0,1fr) auto}.line img{width:64px;height:64px}.wall{padding:20px}}
@media(max-width:400px){.line>b{grid-column:2}}`;
