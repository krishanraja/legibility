import { describe, expect, it } from "vitest";
import { matchesCitation, validateWorkerResult, type WorkerEnvelope } from "./worker-result";

const now = Date.parse("2026-12-22T12:00:00Z");
const iso = (offset: number) => new Date(now + offset).toISOString();
const at = iso(0);
const ttl = 7 * 24 * 60 * 60 * 1000;
const url = "https://catalogue.example/item/kettle";
const gtin = "8076800195057";
const id = "lg_" + "a".repeat(27);
const title = "Rook enamel kettle 1.5 L";
const band = { low: 48, high: 48, currency: "GBP", n_sources: 1, as_of: at };
const product = {
  title,
  url,
  brand: "Rook",
  sku: "KET-15",
  model: null,
  category: null,
  mpn: null,
  gtin: null,
  price: band,
  availability: "in_stock",
  reviews: null,
  attributes: {},
} satisfies NonNullable<WorkerEnvelope["product"]>;
const fields = {
  title: 0.92,
  brand: 0.92,
  sku: 0.92,
  availability: 0.92,
  priceLow: 0.92,
  priceHigh: 0.92,
  currency: 0.92,
};
const source = { method: "jsonld" as const, url, fetched_at: at };
const live: WorkerEnvelope = {
  request_id: "req_local001",
  input: { url },
  product,
  confidence: 1,
  method: "jsonld",
  field_confidence: fields,
  sources: [source],
  cost_usd: 0.003,
  cached: false,
  as_of: at,
  calibration_version: "iso-63-2026-07-05",
  legibility_id: id,
};
const hit: WorkerEnvelope = {
  ...live,
  method: "cache",
  cached: true,
  cost_usd: 0.0002,
  sources: [{ method: "cache", fetched_at: at }],
};
const empty: WorkerEnvelope = {
  ...live,
  product: null,
  confidence: 0,
  method: "render",
  sources: [],
  cost_usd: 0.001,
  field_confidence: {},
  calibration_version: null,
  legibility_id: null,
};
const taken: WorkerEnvelope = { ...empty, method: "cache", cost_usd: 0.0002, reason: "takedown" };
const barcode: WorkerEnvelope = {
  ...live,
  input: { gtin },
  method: "barcode",
  cost_usd: 0.008,
  product: {
    title: "Spaghetti N° 5",
    gtin,
    brand: "Barilla",
    attributes: { quantity: "500 g" },
    price: null,
    url: null,
    availability: "unknown",
  },
  sources: [
    { method: "barcode", fetched_at: at },
    { method: "barcode", fetched_at: at },
  ],
  field_confidence: { title: 0.9775, brand: 0.9775, gtin: 0.9775 },
};
const named: WorkerEnvelope = {
  ...live,
  input: { name: title },
  cost_usd: 0.009,
  legibility_id: null,
};
const agreement: WorkerEnvelope = {
  ...live,
  sources: [source, { ...source, method: "opengraph" }],
  cost_usd: 0.005,
  product: { ...product, price: { ...band, n_sources: 2 } },
  field_confidence: {
    ...fields,
    title: 0.9776,
    priceLow: 0.9776,
    priceHigh: 0.9776,
    currency: 0.9776,
  },
};
type Input = Parameters<typeof validateWorkerResult>[1];
const check = (body: WorkerEnvelope, input: Input = body.input) =>
  validateWorkerResult(body, input, now);
const invalid = (body: unknown, input: Input = { url }, reason = "shape") => {
  const failure = { ok: false, reason };
  const raw = body as WorkerEnvelope;
  expect(validateWorkerResult(body, input, now)).toEqual(
    reason === "identity" || reason === "price"
      ? { ...failure, attempt: { cost_usd: raw.cost_usd, cached: raw.cached } }
      : failure,
  );
};

describe("real extraction response contracts", () => {
  it.each([live, hit, empty, taken, named, barcode, agreement])(
    "accepts $method for $input",
    (body) => {
      expect(check(body)).toEqual({ ok: true, envelope: body });
    },
  );
  it("keeps valid optional fields, legitimate numbers in titles and a missing persistence ID", () => {
    const enriched: WorkerEnvelope = {
      ...live,
      legibility_id: null,
      product: {
        ...product,
        title: "New Balance 500",
        model: "ABC",
        mpn: "500",
        category: "Shoes",
        gtin,
        attributes: { synthetic: true, weight: 1.2, colour: "Red" },
        reviews: { rating: 4.4, count: 12 },
      },
      field_confidence: {
        ...fields,
        model: 0.92,
        mpn: 0.92,
        category: 0.92,
        gtin: 0.92,
        rating: 0.92,
        reviewCount: 0.92,
      },
    };
    expect(check(enriched)).toEqual({ ok: true, envelope: enriched });
    expect(
      check({
        ...enriched,
        product: {
          ...enriched.product!,
          title: "Trial and Error",
          reviews: { rating: 5, count: 0 },
        },
      }).ok,
    ).toBe(true);
  });
  it("allows an ambiguous price to be absent even when the page identified a currency", () => {
    const { priceLow, priceHigh, ...rest } = fields;
    expect(
      check({ ...live, product: { ...product, price: null }, field_confidence: rest }).ok,
    ).toBe(true);
  });
  it("keeps GTIN, missing-provider, search outage and stricter cache results", () => {
    expect(check({ ...empty, input: { gtin }, cost_usd: 0 }).ok).toBe(true);
    expect(check({ ...empty, input: named.input, cost_usd: 0.005 }).ok).toBe(true);
    expect(check({ ...empty, cost_usd: 0 }, { url, min_confidence: 0 }).ok).toBe(true);
    expect(
      check({
        ...hit,
        product: barcode.product,
        input: { gtin },
        field_confidence: barcode.field_confidence,
      }).ok,
    ).toBe(true);
    expect(
      check({ ...hit, product: null, confidence: 0.75 }, { url, min_confidence: 0.9 }).ok,
    ).toBe(true);
    expect(
      check({
        ...live,
        product: null,
        confidence: 0,
        legibility_id: null,
        sources: [{ ...source, url: "https://elsewhere.example/p" }],
      }).ok,
    ).toBe(true);
  });
  it("matches an explicit gate even at zero, without treating weak observations as cached", () => {
    const weak: WorkerEnvelope = {
      ...live,
      product: { title: "Rook kettle", price: null, availability: "unknown", url, attributes: {} },
      field_confidence: { title: 0.72 },
      confidence: 0,
      legibility_id: null,
      method: "opengraph",
      sources: [{ ...source, method: "opengraph" }],
    };
    expect(check(weak, { url, min_confidence: 0 }).ok).toBe(true);
    expect(check({ ...weak, product: null }).ok).toBe(true);
    expect(check({ ...live, confidence: 0.7 }).ok).toBe(true);
    invalid(weak, { url }, "confidence");
    invalid({ ...weak, legibility_id: id }, { url, min_confidence: 0 }, "provenance");
    invalid({ ...live, confidence: 0.8 }, { url, min_confidence: 0.9 }, "confidence");
    invalid({ ...live, legibility_id: null, product: null }, { url }, "confidence");
  });
});

describe("closed reasons and bounded fields", () => {
  it("refuses malformed responses without reflecting a value", () => {
    for (const body of [
      null,
      [],
      {},
      false,
      "<html>",
      { ...live, unknown: "sensitive value" },
      { ...live, product: {} },
      { ...live, product: [] },
      { ...live, product: "yes" },
    ])
      invalid(body);
    expect(validateWorkerResult(null, { url })).toEqual({ ok: false, reason: "shape" });
  });
  it("requires every envelope field supplied by the worker, including defaults", () => {
    for (const key of Object.keys(live)) invalid({ ...live, [key]: undefined });
  });
  it("bounds identifiers, method, cost, confidences and model metadata", () => {
    for (const patch of [
      { request_id: "request made by someone" },
      { request_id: "req_" + "a".repeat(97) },
      { legibility_id: "lg_only_part" },
      { method: "not_a_method" },
      { reason: "unknown" },
      { cached: "false" },
      { confidence: -0.1 },
      { confidence: 1.01 },
      { confidence: Infinity },
      { confidence: NaN },
      { cost_usd: -1 },
      { cost_usd: 1.01 },
      { cost_usd: "0.003" },
      { cost_usd: Infinity },
      { field_confidence: { ...fields, brand: 2 } },
      { field_confidence: { title: NaN } },
      { field_confidence: { ...fields, secret: 1 } },
      { calibration_version: "" },
      { calibration_version: "\n" },
      { calibration_version: "x".repeat(97) },
      { sources: Array(9).fill(source) },
      { sources: [{ ...source, private: "field" }] },
    ])
      invalid({ ...live, ...patch });
  });
  it("rejects impossible product fields and arbitrary nested data", () => {
    for (const patch of [
      { title: "    " },
      { title: "\u202ebidi" },
      { title: "x\nvalue" },
      { title: "..." },
      { title: "x".repeat(513) },
      { brand: "x".repeat(257) },
      { gtin: "0000000000000" },
      { gtin: "123456789" },
      { gtin: "8076800195058" },
      { availability: "available" },
      { reviews: { count: -1, rating: 1 } },
      { reviews: { count: 0.1, rating: 2 } },
      { reviews: { rating: 6, count: 1 } },
      { attributes: { ignored: null } },
      { attributes: { nested: {} } },
      { attributes: { raw: Infinity } },
      { attributes: { prototype: 42 } },
      { attributes: { ["x".repeat(129)]: 1 } },
      { attributes: { key: "x".repeat(513) } },
      { attributes: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [i, i])) },
      { description: "extra text" },
      { price: undefined },
    ])
      invalid({ ...live, product: { ...product, ...patch } });
  });
  it("checks every echoed selector against the original request and validates the optional gate", () => {
    for (const input of [
      { url: "https://other.example/" },
      { gtin },
      { url, name: title },
      { url, gtin },
      {},
      { url, min_confidence: null },
      { url, min_confidence: 1.1 },
      { url, min_confidence: "0.7" },
      { url, min_confidence: NaN },
    ])
      invalid(live, input, "input");
    for (const input of [
      {},
      { url: undefined },
      { gtin: "ABC" },
      { name: "  " },
      { url, name: title },
      { url, min_confidence: 1 },
    ])
      invalid({ ...live, input });
    invalid(barcode, { gtin: "0000000000017" }, "input");
    invalid(named, { name: "Rook coffee pot" }, "input");
  });
});

describe("observation time and provenance", () => {
  it("requires the same instant, allows equivalent offsets and expires exactly at seven days", () => {
    const differentFormat = "2026-12-22T13:00:00+01:00";
    expect(check({ ...live, sources: [{ ...source, fetched_at: differentFormat }] }).ok).toBe(true);
    expect(validateWorkerResult(hit, { url }, now + ttl - 1).ok).toBe(true);
    for (const t of [now - 1, now + ttl, NaN, Infinity])
      expect(validateWorkerResult(hit, { url }, t)).toEqual({ ok: false, reason: "freshness" });
    invalid(
      { ...hit, sources: [{ ...hit.sources[0], fetched_at: iso(-ttl) }] },
      { url },
      "freshness",
    );
    invalid(
      { ...hit, product: { ...product, price: { ...band, as_of: iso(1) } } },
      { url },
      "freshness",
    );
    invalid({ ...empty, as_of: iso(-ttl) }, { url }, "freshness");
    for (const as_of of ["2026-02-30T00:00:00Z", "2026-12-22", "not-a-time", "2026-12-22T12:00:00"])
      invalid({ ...live, as_of });
  });
  it("distinguishes a clean null, withholding, and contradictory absence", () => {
    for (const patch of [
      { product },
      { cached: true },
      { legibility_id: id },
      { confidence: 0.2 },
      { field_confidence: fields },
      { calibration_version: live.calibration_version },
      { method: "jsonld" },
      { reason: "takedown" },
    ])
      invalid({ ...empty, ...patch }, { url }, "provenance");
    invalid({ ...taken, input: named.input }, named.input, "provenance");
    invalid({ ...taken, cost_usd: 0 }, { url }, "provenance");
    invalid({ ...taken, method: "render" }, { url }, "provenance");
  });
  it("does not let a live result masquerade as cached or a cache hit lose its metadata", () => {
    for (const patch of [
      { method: "jsonld", sources: [source] },
      { legibility_id: null },
      { cost_usd: 0.003 },
      { confidence: 0.6 },
      { sources: [] },
      { sources: [...hit.sources, ...hit.sources] },
      { sources: [{ ...hit.sources[0], url }] },
      { cached: false },
    ])
      invalid({ ...hit, ...patch }, { url }, "provenance");
    invalid({ ...hit, input: named.input }, named.input, "provenance");
  });
  it("requires sources, calibration, field evidence and matching method for scored results", () => {
    for (const patch of [
      { reason: "takedown" },
      { calibration_version: null },
      { field_confidence: {} },
      { field_confidence: { title: 0 } },
      { sources: [] },
      { sources: [{ method: "jsonld", fetched_at: at }] },
      { method: "shopify" },
      { sources: [source, source] },
      { cost_usd: 0 },
      { product: null },
      { sources: [source, { ...source, method: "opengraph", url: "https://elsewhere.example/p" }] },
      { sources: [source, { ...source, method: "barcode" }] },
      { sources: [source, { ...source, method: "cache" }] },
    ])
      invalid({ ...live, ...patch }, { url }, "provenance");
    invalid({ ...named, legibility_id: id }, named.input, "provenance");
    for (const patch of [
      { cost_usd: 0 },
      { sources: [{ ...barcode.sources[0], url }] },
      { sources: [...barcode.sources, source] },
      { sources: [source, ...barcode.sources.slice(1)] },
    ])
      invalid({ ...barcode, ...patch }, { gtin }, "provenance");
  });
});

describe("attribution and identity", () => {
  it("rejects an unverified storefront selection on a saved hit, a search and an indirect citation", () => {
    const selection = "https://catalogue.example/products/kettle?variant=2";
    const selected = { ...product, url: selection };
    const citation = { ...source, url: selection };
    const request = { url: url + "?variant=2" };
    const input = { url: selection };
    invalid({ ...hit, input, product: selected }, input, "identity");
    invalid({ ...named, sources: [citation], product: selected }, named.input, "identity");
    invalid(
      { ...live, input: request, sources: [citation], product: { ...product, ...request } },
      request,
      "identity",
    );
    expect(matchesCitation(request.url, selection)).toBe(false);
    expect(matchesCitation(selection, request.url)).toBe(false);
  });

  it("removes another caller's tracking and fragments but keeps legitimate variant selectors without mutation", () => {
    const base = url + "?variant=blue&sku=KET-15";
    const input = { url: base + "&utm_campaign=two#own" };
    const previous = {
      ...product,
      url: base + "&UTM_source=one&ref=private&fbclid=private&mc_eid=private#private",
    };
    const body = { ...hit, input, product: previous };
    const actual = check(body);
    expect(actual).toMatchObject({
      ok: true,
      envelope: { input: { url: base }, product: { url: base } },
    });
    expect(JSON.stringify(actual)).not.toContain("private");
    expect(body.product.url).toContain("private");
    expect(
      check({ ...live, input, product: previous, sources: [{ ...source, url: previous.url }] }),
    ).toMatchObject({ ok: true, envelope: { sources: [{ url: base }] } });
    invalid({ ...body, product: { ...previous, url: url + "?variant=red" } }, input, "identity");
  });
  it("recognises equivalent variant encoding but withholds a citation for a different variant", () => {
    const input = { url: url + "?variant=sea%20blue" };
    const item = { ...product, url: url + "?variant=sea+blue&utm_medium=referral" };
    expect(check({ ...hit, input, product: item })).toMatchObject({
      ok: true,
      envelope: { product: { url: url + "?variant=sea+blue" } },
    });
    invalid(
      { ...live, input, product: item, sources: [{ ...source, url: url + "?variant=red" }] },
      input,
      "identity",
    );
    const alias = url.replace("https://", "https://www.");
    expect(
      check({ ...live, product: { ...product, url: alias }, sources: [{ ...source, url: alias }] })
        .ok,
    ).toBe(true);
  });
  it("accepts www redirects, rejects unrelated sites, credentials, malformed and private URLs", () => {
    expect(
      check({ ...live, sources: [{ ...source, url: "https://www.catalogue.example/item/final" }] })
        .ok,
    ).toBe(true);
    invalid(
      { ...live, sources: [{ ...source, url: "https://catalogue.example.other.test/item" }] },
      { url },
      "identity",
    );
    invalid({ ...live, product: { ...product, url: null } }, { url }, "identity");
    for (const address of [
      "invalid",
      "http://[broken",
      "file:///tmp/file",
      "http://127.0.0.1/",
      "http://[::1]/",
      "http://single/",
      "https://me:secret@shop.example",
      "https://shop.example:5000",
      "https://local.internal",
      "http://host.private",
      "https://a.aaa.localhost",
      "https://e.x\\y",
      "https://" + "a.".repeat(130) + "test",
      "https://example.test/" + "x".repeat(4096),
    ])
      invalid({ ...live, sources: [{ ...source, url: address }] });
  });
  it("refuses page states, unsupported fields, and contradicted barcode identities", () => {
    for (const title of [
      "Page not found",
      "404",
      "Error 404 | Market",
      "Access Denied",
      "Just a moment...",
      "Search results - Shop",
    ])
      invalid({ ...live, product: { ...product, title } }, { url }, "identity");
    for (const key of ["brand", "sku", "availability"])
      invalid({ ...live, field_confidence: { ...fields, [key]: 0 } }, { url }, "identity");
    for (const field_confidence of [fields, { ...fields, rating: 1 }])
      invalid(
        { ...live, product: { ...product, reviews: { rating: 5, count: 2 } }, field_confidence },
        { url },
        "identity",
      );
    for (const patch of [{ gtin: "0000000000017" }, { price: band }, { url }])
      invalid({ ...barcode, product: { ...barcode.product, ...patch } }, { gtin }, "identity");
    invalid(
      { ...barcode, field_confidence: { ...barcode.field_confidence, title: 0.782 } },
      { gtin },
      "identity",
    );
  });
  it("requires support for every specified size and holds ambiguous quantities", () => {
    for (const name of ["Rook kettle", "Rook 1,5 L", "Rook 1500 ml"])
      expect(check({ ...named, input: { name } }).ok).toBe(true);
    for (const name of ["Rook 1 L and 2 L", "Rook 1,000 L", "Rook 1.5 L and 2 L"]) {
      const input = { name };
      invalid({ ...named, input }, input, "identity");
    }
    invalid({ ...named, product: { ...product, title: "Rook kettle" } }, named.input, "identity");
    invalid(
      { ...named, product: { ...product, title: "Rook enamel kettle 2 L" } },
      named.input,
      "identity",
    );
    invalid(
      { ...named, sources: [{ ...source, url: "https://shop.example/p" }] },
      named.input,
      "identity",
    );
  });
});

describe("price evidence", () => {
  it("bounds values, currency, attribution counts and observation time", () => {
    for (const patch of [
      { low: -1 },
      { high: Infinity },
      { high: Number.MAX_SAFE_INTEGER },
      { low: "48" },
      { currency: "gbp" },
      { currency: "BAD" },
      { currency: "XXX" },
      { currency: "XTS" },
      { currency: "$" },
      { n_sources: 0 },
      { n_sources: 1.5 },
      { n_sources: 9 },
      { as_of: "missing" },
    ])
      invalid({ ...live, product: { ...product, price: { ...band, ...patch } } });
  });
  it("refuses inverted bands, unsupported amounts, stale scores and false corroboration", () => {
    for (const price of [null, { ...band, low: 49 }, { ...band, n_sources: 2 }])
      invalid({ ...live, product: { ...product, price } }, { url }, "price");
    for (const key of ["priceLow", "priceHigh", "currency"])
      invalid({ ...live, field_confidence: { ...fields, [key]: 0 } }, { url }, "price");
    invalid(
      {
        ...live,
        product: { ...product, price: null },
        field_confidence: { ...fields, priceLow: 0 },
      },
      { url },
      "price",
    );
    const cached = {
      ...agreement,
      method: hit.method,
      cost_usd: hit.cost_usd,
      sources: hit.sources,
      cached: true,
    };
    expect(check(cached).ok).toBe(true);
    for (const e of [agreement, cached]) {
      for (const patch of [
        { priceLow: 0.8464, priceHigh: 0.8464 },
        { priceLow: 0.92, priceHigh: 0.92, currency: 0.92 },
        { priceHigh: 0.8464 },
        { title: 0.8464 },
      ])
        invalid(
          { ...e, field_confidence: { ...agreement.field_confidence, ...patch } },
          { url },
          "price",
        );
    }
  });
});

describe("explicit options in a product URL", () => {
  const selected = (query: string, cached: boolean) => {
    const address = url + "?" + query;
    return {
      ...(cached ? hit : live),
      input: { url: address },
      product: { ...product, url: address },
      sources: cached ? hit.sources : [{ ...source, url: address }],
    };
  };

  it.each([
    "sku=KET-20",
    "sku=KET-15&SKU=KET-20",
    "s%6bu=KET-015",
    "model=KET-15",
    "mpn=KET-15",
    "gtin=8076800195057",
    "size=2%20litres",
    "capacity=1500ml&capacity=2L",
    "volume=200CL",
    "weight=1.5kg",
    "sku=KET-15&size=200cl",
  ])("withholds an unsupported %s even when all URLs agree", (query) => {
    for (const cached of [true, false]) {
      const body = selected(query, cached);
      invalid(body, body.input, "identity");
    }
  });
  it.each([
    "SKU=KET-15&capacity=1500ml",
    "size=1%2C5+litres&volume=150cl",
    "sku=KET-15&sku=KET-15",
    "variant=40958951&quantity=2",
    "size=5",
  ])("keeps the supported selection or opaque identifier %s", (query) => {
    for (const cached of [true, false]) expect(check(selected(query, cached)).ok).toBe(true);
  });
  it.each([
    ["color=red", "Rook Blue Kettle", {}],
    ["Colour=red", "Rook Kettle", { Color: "Blue" }],
    ["colour=blue", "Rook Kettle", { Colour: "Blue", color: "Yellow" }],
    ["material=glass", "Rook Steel Kettle", {}],
    ["material=steel", "Rook Kettle", { material: "Aluminum" }],
    ["COLOR=red&colour=blue", "Rook Kettle", {}],
    ["material=glass&material=steel", "Rook Kettle", {}],
    ["material=glass&color=blue", "Rook Blue Kettle", { material: "steel" }],
  ] as const)(
    "withholds direct conflicts with %s on a fresh or cached listing",
    (query, label, attributes) => {
      for (const cached of [true, false]) {
        const body = selected(query, cached);
        const item = { ...body.product, title: label, attributes };
        invalid({ ...body, product: item }, body.input, "identity");
      }
    },
  );
  it.each([
    ["color=Gray", "Rook Grey Kettle", {}],
    ["color=gray", "Rook Kettle", { colour: "Stone Grey" }],
    ["material=aluminum", "Rook Aluminium Kettle", { material: "aluminium" }],
    ["material=steel", "Rook Stainless Steel Kettle", {}],
    ["color=blue&colour=blue", "Rook Blue Kettle", {}],
    ["color=blue", "Red Star Kettle", {}],
    ["color=blue", "Kettle", { finish: "white" }],
    ["color=2105", "Red Kettle", {}],
    ["color=white+and+black", "Black and White Kettle", {}],
  ] as const)(
    "preserves compatible and opaque %s without mistaking the brand for an option",
    (query, label, attributes) => {
      const body = selected(query, false);
      const item = { ...body.product, title: label, brand: "Red Star", attributes };
      expect(check({ ...body, product: item })).toMatchObject({ ok: true });
    },
  );
  it("tests an unbranded listing and optional attributes independently", () => {
    const body = selected("color=blue", true);
    const { brand: _brand, ...unbranded } = fields;
    const item = { ...body.product, brand: null, title: "Blue kettle" };
    expect(check({ ...body, product: item, field_confidence: unbranded })).toMatchObject({
      ok: true,
    });
  });
  it("checks options on a cited product discovered through a name search", () => {
    const response = selected("sku=KET-20", false);
    const input = { name: title };
    const fromSearch = { ...response, input, legibility_id: null };
    expect(check({ ...selected("sku=KET-15", false), input, legibility_id: null }).ok).toBe(true);
    invalid(fromSearch, input, "identity");
  });
});

describe("named options in a product path", () => {
  const path = (from: string, to = from, cached = false): WorkerEnvelope => {
    const address = url + "/" + from;
    return {
      ...(cached ? hit : live),
      input: { url: address },
      product: { ...product, url: address },
      sources: cached ? hit.sources : [{ ...source, url: url + "/" + to }],
    };
  };

  it.each(["sku/KET-20", "sk%75/KET-20", "sku/KET-15/sku/KET-20", "capacity/2000ml", "size/2L"])(
    "checks %s against the listing even on a hit",
    (selection) => {
      for (const cached of [false, true]) {
        const body = path(selection, selection, cached);
        invalid(body, body.input, "identity");
      }
    },
  );

  it.each([
    ["variant/blue", "variant/red"],
    ["variants/123", "variants/1234"],
    ["variants/123", "products/cup"],
    ["sku/KET-15", "sku/KET-20"],
    ["products/cup", "sku/KET-20"],
    ["size/M/model/123", "size/L/model/123"],
    ["finish/matte", "finish/gloss"],
    ["colour/blue", "colour/Blue"],
    ["colour/blue", "colour/blueish"],
    ["variant/12/color/red", "variant/12/color/blue"],
  ])("holds an unverified redirect from %s to %s", (from, to) => {
    const body = path(from, to);
    invalid(body, body.input, "identity");
  });

  it.each([
    ["sku/KET%2D15", "uk/sku/KET-15"],
    ["size/1.5L/", "gb/size/1.5L"],
    ["variant/blue", "gb/variant/blue"],
    ["capacity/1500ml", "capacity/1500ml"],
    ["variant/100%", "uk/variant/100%"],
    ["a/size-guide", "b/guide"],
    ["shop", "new/product"],
  ])("preserves the option or ordinary alias from %s to %s", (from, to) => {
    expect(check(path(from, to)).ok).toBe(true);
  });
});
