import { describe, expect, it } from "vitest";
import { compareChecks, developerNote, fromHistory } from "@/components/check-change";
import { observation } from "./check-history";
import { checkResult, consistentCheck } from "./check-result";
import { verdictHeadline, verdictLabel } from "./cohort";
import { renderVerdictEmail } from "./email";
import { PRODUCT_COPY, PRODUCT_FIX, PRODUCT_ISSUES } from "./markup-evidence";
import { amount } from "./product-markup";
import { classify } from "./readability";

const script = (body: string) => `<script type="application/ld+json">${body}</script>`;
const block = (value: unknown) => script(JSON.stringify(value));
const product = (offers: unknown, more = {}) =>
  block({ "@type": "Product", name: "Jumper", offers, ...more });
const offer = (more = {}) => ({
  "@type": "Offer",
  price: "93.00",
  priceCurrency: "EUR",
  availability: "https://schema.org/InStock",
  ...more,
});
const tag = (name: string, content: string) => `<meta property="${name}" content="${content}">`;
const shop = block({ "@type": "Organization", name: "Shop" });
const host = "shop.example";
const checked_at = "2026-12-25T12:00:00.900Z";
const read = (html: string) => {
  const verdict = classify(200, html);
  const method = verdict.method as "jsonld" | "opengraph" | "none";
  return { ...verdict, method, host, checked_at, http_status: 200 };
};

describe("A page about one product must give a machine a price and a stock status", () => {
  it.each([
    ["one offer", product(offer())],
    ["a list of offers", product([{ "@type": "Offer" }, offer()])],
    ["a price range", product({ ...offer({ price: undefined }), lowPrice: 9, highPrice: 12 })],
    ["a nested offer", product({ "@type": "AggregateOffer", offers: [offer()] })],
    [
      "a price specification",
      product(offer({ price: null, priceSpecification: [{ price: 93 }, "sale"] })),
    ],
    ["a product inside a graph", block({ "@graph": [JSON.parse(product(offer()).slice(35, -9))] })],
    [
      "variants with their own offers",
      block({
        "@type": "ProductGroup",
        name: "J",
        hasVariant: [{ "@type": "Product", offers: offer() }],
      }),
    ],
    [
      "a main entity",
      block({ "@type": "WebPage", mainEntity: { "@type": "Product", offers: offer() } }),
    ],
  ])("passes with %s", (_, html) =>
    expect(classify(200, shop + html)).toMatchObject({ readable: true, method: "jsonld" }),
  );

  it.each([
    ["price", product(undefined)],
    ["price", product([])],
    ["price", product(offer({ price: "Call us" }))],
    ["price", product(offer({ price: "" }))],
    // One capital letter hid the stock of every product on a real shop.
    ["stock", product({ ...offer({ availability: undefined }), Availability: "InStock" })],
    ["range", product({ ...offer({ price: undefined }), lowPrice: 1799, highPrice: 0 })],
    // One stray comma hid the price and the stock on another.
    ["broken", script('{"@type":"Product","name":"Amp","offers":{"price":"5200"},}')],
    ["broken", script('{"@type":["https://schema.org/ProductGroup"],"name":"Amp",}')],
  ] as const)("stops a page with a problem: %s (%#)", (issue, html) => {
    const og = tag("og:title", "x") + tag("og:type", "product");
    expect(classify(200, shop + og + html)).toEqual({
      readable: false,
      reason: "no_structured_data",
      method: "none",
      detail: PRODUCT_ISSUES[issue],
    });
  });

  it("compares the markup with the page's own price tag", () => {
    const wrong = product(offer({ price: 65.95 }));
    const amountTag = tag("product:price:amount", "93");
    const euro = tag("product:price:currency", "EUR") + tag("og:price:currency", "GBP");
    expect(classify(200, wrong + amountTag + euro).detail).toBe(PRODUCT_ISSUES.conflict);
    expect(classify(200, wrong + amountTag).detail).toBe(PRODUCT_ISSUES.conflict);
    for (const html of [
      product(offer()) + amountTag + euro,
      // Another currency, a sale price, a zero and an unreadable tag prove nothing.
      wrong + amountTag + tag("product:price:currency", "GBP"),
      wrong + amountTag + tag("product:sale_price:amount", "65.95"),
      wrong + tag("product:price:amount", "0"),
      wrong + tag("product:price:amount", "from 93"),
      product({ ...offer({ price: undefined }), lowPrice: 90, highPrice: 95 }) + amountTag,
    ])
      expect(classify(200, html).readable).toBe(true);
    const unlabelled = product(offer({ price: 65.95, priceCurrency: undefined }));
    expect(classify(200, unlabelled + amountTag + euro).detail).toBe(PRODUCT_ISSUES.conflict);
  });

  it("leaves lists, related items and broken blocks about something else alone", () => {
    const item = { "@type": "Product", name: "Lamp" };
    for (const html of [
      block({ "@type": "ItemList", itemListElement: [{ item }] }),
      block([item, { ...item, name: "Rug" }]),
      product(offer(), { isRelatedTo: [item] }),
      shop + script('{"@type":"BreadcrumbList",}'),
      // A second, valid copy of the same product still gives the facts.
      product(offer()) + script('{"@type":"Product","name":"Jumper",}'),
    ])
      expect(classify(200, html).readable).toBe(true);
  });

  it("survives deeply nested product data", () => {
    const deep = '{"offers":'.repeat(20_000) + "{}" + "}".repeat(20_000);
    const html = script(`{"@type":"Product","offers":${deep}}`);
    expect(classify(200, html).detail).toBe(PRODUCT_ISSUES.price);
  });

  it("reads the ways shops write an amount", () => {
    expect(
      ["1099.99", "1,099.99", "1.099,99", "93,5", " 93 ", 93, "1,099", "1.099"].map(amount),
    ).toEqual([1099.99, 1099.99, 1099.99, 93.5, 93, 93, 1099, 1.099]);
    for (const value of ["", "£93", "1.2.3", "from 93", null, undefined, Infinity, true])
      expect(amount(value)).toBeNull();
  });
});

describe("The finding reads the same everywhere it is shown", () => {
  const bad = read(product(offer({ availability: undefined })));
  const good = { ...read(product(offer())), checked_at: "2026-12-26T12:00:00.900Z" };

  it("is accepted from the server, saved and read back", () => {
    const moved = { ...bad, detail: bad.detail + " (redirected to www.shop.example)" };
    for (const result of [bad, moved]) {
      expect(checkResult(result, host, Date.parse(checked_at))).toEqual(result);
      const { reason, ...record } = result;
      const row = { ...record, id: crypto.randomUUID(), failure_reason: reason };
      expect(observation.safeParse(row).success).toBe(true);
    }
    expect(consistentCheck({ ...bad, reason: "js_shell" })).toBe(false);
    expect(consistentCheck({ ...bad, http_status: undefined })).toBe(false);
  });

  it("names the product problem in the headline, label, email and developer note", () => {
    const { reason, detail } = bad;
    expect(verdictHeadline(false, reason, host, detail)).toBe(
      "The price or stock details on shop.example have a problem.",
    );
    expect(verdictLabel(false, reason, detail)).toBe("Problem with price or stock");
    const mail = renderVerdictEmail(bad, "https://legibility.example");
    for (const words of [PRODUCT_COPY, PRODUCT_FIX, PRODUCT_ISSUES.stock])
      expect(mail.text).toContain(words);
    const note = developerNote(bad);
    expect(note).toContain(PRODUCT_FIX);
    expect(note).toContain("was not compared with what a shopper sees");
  });

  it("describes a change in either direction", () => {
    const row = (r: typeof bad) =>
      fromHistory({ ...r, id: crypto.randomUUID(), failure_reason: r.reason, checker_version: 2 });
    expect(compareChecks(row(bad), row(good))).toBe(
      "We did not see the price or stock problem this time.",
    );
    const earlier = { ...good, checked_at: "2026-12-24T12:00:00.900Z" };
    expect(compareChecks(row(earlier), row(bad))).toBe(
      "We now find a problem with the price or stock details.",
    );
  });
});
