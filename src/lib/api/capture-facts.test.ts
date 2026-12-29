import { describe, expect, it } from "vitest";
import { agentFacts, captureFacts, disputeNotes, seenFacts, visibleText } from "./capture-facts";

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
    expect(seenFacts(`<meta property="og:title" content="From tag"><body></body>`).title).toBe(
      "From tag",
    );
  });

  it("marks price, item and terms as the same or not", () => {
    const facts = captureFacts(PAGE);
    expect(facts.disputes).toHaveLength(3);
    const notes = disputeNotes(
      { title: "A", price: "1", stock: null, shipping: null, returns: "30 days", checkout: null },
      {
        title: "B",
        price: "2",
        stock: null,
        shipping: null,
        returns: "14 days",
        checkout: null,
        currency: null,
        availability: null,
      },
    );
    expect(notes.every((note) => !note.same)).toBe(true);
    expect(
      disputeNotes(
        { title: "A", price: null, stock: null, shipping: null, returns: null, checkout: null },
        {
          title: "A",
          price: null,
          stock: null,
          shipping: null,
          returns: null,
          checkout: null,
          currency: null,
          availability: null,
        },
      ).every((note) => note.same),
    ).toBe(true);
  });
});
