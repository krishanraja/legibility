import { describe, expect, it } from "vitest";
import { disputeNotes } from "./capture-compare";
import {
  agentFacts,
  captureFacts,
  seenFacts,
  visibleText,
  type AgentFacts,
  type SeenFacts,
} from "./capture-facts";

const PAGE = `<html><head><title>Brass lamp</title>
<meta property="og:title" content="Brass lamp">
<meta property="product:price:amount" content="60.00">
<meta property="product:price:currency" content="GBP">
<script type="application/ld+json">{"@type":"Product","name":"Brass lamp","offers":{"@type":"Offer","price":"60.00","priceCurrency":"GBP","availability":"https://schema.org/InStock","hasMerchantReturnPolicy":{"merchantReturnDays":30}}}</script>
<script type="application/ld+json">{not json</script>
<style>.x{}</style>
</head><body>
<p>Brass lamp £60.00 In stock. Free shipping over £40. Returns within 30 days. Checkout with a card.</p>
<noscript>hidden</noscript>
</body></html>`;

describe("prices the shop does not charge now", () => {
  const data = (offers: object) =>
    `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Lamp", offers })}</script>`;
  it("leaves out a crossed-out price", () => {
    const seen = seenFacts("<h1>Lamp</h1><del>£80.00</del> <ins>£60.00</ins>");
    expect(seen.price).toBe("£60.00");
    expect(visibleText("<s>£80</s> £60</s>")).toBe("£80 £60");
  });
  it("leaves out old, unit and member prices beside the offer's own", () => {
    const extra = [
      { priceType: "https://schema.org/StrikethroughPrice", price: 80 },
      { referenceQuantity: { value: 100 }, price: 0.5 },
      { validForMemberTier: {}, price: 55 },
    ];
    expect(agentFacts(data({ price: 60, priceSpecification: extra })).price).toBe("60");
    expect(
      agentFacts(data({ priceSpecification: [...extra, "x", null, { price: 61 }] })).price,
    ).toBe("61");
  });
  it("never puts two currencies in one range", () => {
    const offers = [
      { price: 60, priceCurrency: "GBP" },
      { price: 75, priceCurrency: "USD" },
      { price: 65 },
    ];
    expect(agentFacts(data(offers))).toMatchObject({ price: "60 to 65", currency: "GBP" });
  });
});

describe("an offer with no price", () => {
  it("keeps the page's product tag and still reads the stock", () => {
    const html = `<meta property="product:price:amount" content="45"><script type="application/ld+json">${JSON.stringify(
      {
        "@type": "Product",
        name: "Lamp",
        offers: { "@type": "Offer", availability: "https://schema.org/InStock" },
      },
    )}</script>`;
    expect(agentFacts(html)).toMatchObject({
      price: "45",
      availability: "https://schema.org/InStock",
    });
  });
});

describe("what a page shows a person and an agent", () => {
  it("reads visible words and leaves scripts out", () => {
    expect(visibleText(PAGE)).toContain("Brass lamp");
    expect(visibleText(PAGE)).not.toContain("InStock");
    expect(visibleText("<style>secret</style><p>shown</p>")).toBe("shown");
    expect(visibleText("<noscript>no</noscript><p>yes</p>")).toBe("yes");
  });

  it("takes a person's facts from the title and the visible words", () => {
    const seen = seenFacts(PAGE);
    expect(seen.title).toBe("Brass lamp");
    expect(seen.price).toMatch(/60/);
    expect(seen.stock?.toLowerCase()).toContain("stock");
    expect(seen.shipping?.toLowerCase()).toContain("shipping");
    expect(seen.returns?.toLowerCase()).toContain("return");
    expect(seen.checkout?.toLowerCase()).toContain("checkout");
  });

  it("takes an agent's facts from JSON-LD and product tags", () => {
    const agent = agentFacts(PAGE);
    expect(agent.title).toBe("Brass lamp");
    expect(agent.price).toBe("60");
    expect(agent.currency).toBe("GBP");
    expect(agent.availability).toContain("InStock");
    expect(agent.returns).toContain("merchantReturnDays");
  });

  it("reads flipped meta tags, offer arrays, shipping details and a nameless page", () => {
    const html = `<html><head>
      <meta content="Kettle" property="og:title">
      <meta content="12" name="og:price:amount">
      <meta content="USD" name="og:price:currency">
      <meta content="in stock" name="og:availability">
      <script type="application/ld+json">{"@type":"Product","name":"Kettle","offers":[{"price":12,"priceCurrency":"USD","availability":"InStock"}],"shippingDetails":{"rate":0}}</script>
      </head><body>no price words</body></html>`;
    const agent = agentFacts(html);
    expect(agent.title).toBe("Kettle");
    expect(agent.price).toBe("12");
    expect(agent.shipping).toContain("rate");
    expect(seenFacts("<html><body>plain</body></html>").title).toBeNull();
    expect(agentFacts("<html></html>").title).toBeNull();
    expect(
      agentFacts(`<script type="application/ld+json">{"@type":"Product","name":"X"}</script>`)
        .price,
    ).toBeNull();
    expect(
      agentFacts(
        `<script type="application/ld+json">{"@type":"Product","name":9,"offers":{"lowPrice":4.5,"priceCurrency":"USD"}}</script>`,
      ).price,
    ).toBe("4.5");
    expect(
      agentFacts(`<script type="application/ld+json">{"@type":"Product","offers":[]}</script>`)
        .title,
    ).toBeNull();
    expect(
      agentFacts(
        `<script type="application/ld+json">{"@type":"Organization","name":"Shop"}</script>`,
      ).title,
    ).toBeNull();
    expect(
      agentFacts(`<script type="application/ld+json">{"@type":"Product","name":"Lamp"}</script>`)
        .title,
    ).toBe("Lamp");
    expect(seenFacts("<title>  </title><body></body>").title).toBeNull();
    // A person cannot see a meta tag, so it is never given as something they could read.
    expect(
      seenFacts(`<meta property="og:title" content="From tag"><body></body>`).title,
    ).toBeNull();
  });

  it("reads the price a person would pay, not an earlier price or a delivery threshold", () => {
    const price = (words: string) => seenFacts(`<p>${words}</p>`).price;
    expect(price("Free delivery over £40. Was £80.00 Now £60.00")).toBe("£60.00");
    expect(price("Regular price £80 Sale price £60")).toBe("£60");
    expect(price("Regular price £80 Add to basket")).toBe("£80");
    expect(price("Regular price £80. You may also like: lamp £20")).toBe("£80");
    expect(price("Save £10")).toBeNull();
    expect(price("<b>£</b><b>1,299</b><b>.50</b>")).toBe("£ 1,299.50");
    expect(price("60,00 €")).toBe("60,00 €");
    expect(price("USD 12")).toBe("USD 12");
  });

  it("starts from the main heading, because a menu above it names other prices", () => {
    const seen = seenFacts(
      `<title>Shop</title><h1><img></h1><p>Shade £5. Sold out.</p><h1>Brass <em>lamp</em></h1><p>£60. In stock.</p><h1>More</h1>`,
    );
    expect(seen).toMatchObject({ title: "Brass lamp", price: "£60", stock: "In stock" });
    expect(seenFacts("<p>£5</p><h1>Lamp</h1><p>No price here</p>").price).toBe("£5");
  });

  it("keeps every size's price and stock from the data", () => {
    const agent = agentFacts(
      `<script type="application/ld+json">{"@type":"Product","name":"Lamp","offers":[{"price":60,"availability":"InStock"},{"price":80,"availability":"OutOfStock"}]}</script>`,
    );
    expect(agent).toMatchObject({ price: "60 to 80", stock: "InStock, OutOfStock" });
  });
});

const nothing: SeenFacts = {
  title: null,
  price: null,
  stock: null,
  shipping: null,
  returns: null,
  checkout: null,
};
const row = (topic: string, seen: Partial<SeenFacts>, agent: Partial<AgentFacts>) =>
  disputeNotes(
    { ...nothing, ...seen },
    { ...nothing, currency: null, availability: null, ...agent },
  ).find((note) => note.topic === topic);

describe("whether the two views say the same thing", () => {
  it("finds an ordinary honest page the same in every row it can settle", () => {
    const settled = Object.fromEntries(
      captureFacts(PAGE).disputes.map((note) => [note.topic, note.match]),
    );
    expect(settled).toEqual({
      price: "same",
      item: "same",
      stock: "same",
      returns: "same",
      shipping: "page_only",
      checkout: "page_only",
    });
  });

  it.each([
    ["£60.00", "60", "GBP", "same"],
    ["£60.00", "60", null, "same"],
    ["60,00 €", "60", "EUR", "same"],
    ["$60", "60", "CAD", "same"],
    ["$500", "500", "MXN", "same"],
    ["$60", "60", "GBP", "different"],
    ["1.299 €", "1299", "EUR", "same"],
    ["1.299,00 €", "1299", "EUR", "same"],
    ["£1,299.50", "1299.5", "GBP", "same"],
    ["USD 60", "60", "USD", "same"],
    ["USD 60", "60", "GBP", "different"],
    ["£60", "60", "EUR", "different"],
    ["£60", "80", "GBP", "different"],
    ["60", "60", "GBP", "same"],
    ["£60", "60 to 80", "GBP", "same"],
    ["£70", "60 to 80", "GBP", "unclear"],
    ["£90", "60 to 80", "GBP", "different"],
    ["Ask us", "60", "GBP", "unclear"],
    ["£60", "ask", "GBP", "unclear"],
    [null, "60", "GBP", "data_only"],
    [null, null, "GBP", "neither"],
  ])("price %s against %s %s is %s", (seen, price, currency, match) => {
    expect(row("price", { price: seen }, { price, currency })).toMatchObject({
      match,
      same: match === "same",
    });
  });

  it("reads an item name through a shop's own ending, and never calls two items one", () => {
    const item = (seen: string, agent: string) =>
      row("item", { title: seen }, { title: agent })?.match;
    expect(item("Brass lamp | Shop", "Brass Lamp")).toBe("same");
    expect(item("Brass lamp", "Brass lamp shade")).toBe("unclear");
    expect(item("Acme Brass Lamp 40W", "Brass lamp")).toBe("unclear");
    expect(item("Brass lamp", "Steel lamp")).toBe("different");
  });

  it.each([
    ["In stock", "https://schema.org/InStock", "same", "In stock"],
    ["Sold out", "https://schema.org/InStock", "different", "In stock"],
    ["Pre-order", "PreOrder", "same", "Pre order"],
    ["Back-order", "BackOrder", "same", "Back order"],
    ["In stock", "InStock, OutOfStock", "unclear", "In stock, out of stock"],
    ["In stock", "Soon", "unclear", "Soon"],
  ])("stock %s against %s is %s", (seen, stock, match, agent) => {
    expect(row("stock", { stock: seen }, { stock })).toMatchObject({ match, agent });
  });

  it.each([
    ["Returns within 30 days", '{"merchantReturnDays":30}', "same", "Returns within 30 days"],
    ["30-day returns", '{"merchantReturnDays":"14"}', "different", "Returns within 14 days"],
    ["Returns accepted", '{"merchantReturnDays":14}', "unclear", "Returns within 14 days"],
    [
      "Returns within 30 days",
      '[{"returnPolicyCategory":"https://schema.org/MerchantReturnNotPermitted"}]',
      "different",
      "Returns not accepted",
    ],
    [
      "Returns accepted",
      '{"returnPolicyCategory":"https://schema.org/MerchantReturnNotPermitted"}',
      "unclear",
      "Returns not accepted",
    ],
    [
      "Returns within 30 days",
      '{"@id":"#policy"}',
      "unclear",
      "A returns policy with no number of days",
    ],
    [
      "Returns within 30 days",
      '[{"merchantReturnDays":14},{"merchantReturnDays":30}]',
      "unclear",
      "Returns within 14 days or 30 days",
    ],
    [
      "Returns within 60 days",
      '[{"merchantReturnDays":14},{"merchantReturnDays":30}]',
      "different",
      "Returns within 14 days or 30 days",
    ],
    [
      "Refunds are paid within 5 days",
      '{"merchantReturnDays":30}',
      "unclear",
      "Returns within 30 days",
    ],
    ["Returns", '{"@id":"#policy"}', "unclear", "A returns policy with no number of days"],
    ["Returns", '"see site"', "unclear", '"see site"'],
  ])("returns %s against %s is %s", (seen, returns, match, agent) => {
    expect(row("returns", { returns: seen }, { returns })).toMatchObject({ match, agent });
  });

  it.each([
    ['{"shippingRate":{"value":0}}', "Free delivery"],
    ['{"shippingRate":{"value":4.5,"currency":"GBP"}}', "Delivery 4.5 GBP"],
    ['{"shippingRate":[{"value":"4"}]}', "Delivery 4"],
    ["{}", "Delivery details with no charge given"],
    [`{"cut off ${"x".repeat(200)}`, `{"cut off ${"x".repeat(150)}…`],
  ])("delivery data %s reads as %s, and is left for a person to compare", (shipping, agent) => {
    expect(row("shipping", { shipping: "Free delivery" }, { shipping })).toMatchObject({
      match: "unclear",
      agent,
    });
  });
});
