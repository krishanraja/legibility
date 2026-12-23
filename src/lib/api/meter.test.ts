import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { assessResponse } from "./meter";
import { sampleRead } from "@/test/worker-response";
import type { WorkerInput } from "./worker-result";
const stampFromResponse = (text: string, input: WorkerInput) => assessResponse(text, input).stamp;

/** Build a worker envelope with sensible defaults. */
function envelope(over: Record<string, unknown> = {}) {
  return JSON.stringify({ ...sampleRead(URL_INPUT), legibility_id: null, ...over });
}

const URL_INPUT = { url: "https://www.allbirds.com/products/mens-wool-runner-go" };

describe("stampFromResponse: the billing gate", () => {
  it("bills a trusted read above the gate", () => {
    const s = stampFromResponse(envelope({ confidence: 0.91 }), URL_INPUT);
    expect(s.billable).toBe(true);
    expect(s.product_returned).toBe(true);
  });

  it("bills a read sitting exactly on the 0.7 gate", () => {
    // The gate is documented as "at or above 0.7". This asserts the boundary is inclusive.
    expect(stampFromResponse(envelope({ confidence: 0.7 }), URL_INPUT).billable).toBe(true);
  });

  it("does not bill a read just below the gate", () => {
    expect(stampFromResponse(envelope({ confidence: 0.6999 }), URL_INPUT).billable).toBe(false);
  });

  it("rejects a contradictory high-confidence null unless the caller raised the threshold", () => {
    const s = stampFromResponse(envelope({ product: null, confidence: 0.99 }), URL_INPUT);
    expect(s.billable).toBe(false);
    expect(s.product_returned).toBeNull();
  });

  it("does not bill when confidence is absent", () => {
    const s = stampFromResponse(envelope({ confidence: undefined }), URL_INPUT);
    expect(s.confidence).toBeNull();
    expect(s.billable).toBe(false);
  });

  it("does not bill when confidence is not a number", () => {
    const s = stampFromResponse(envelope({ confidence: "0.9" }), URL_INPUT);
    expect(s.confidence).toBeNull();
    expect(s.billable).toBe(false);
  });
});

describe("stampFromResponse: non-JSON and upstream failures", () => {
  it("still produces a durable stamp for a non-JSON upstream body", () => {
    // This is the path that runs on a 502 from the worker. It must not throw, and it must
    // still yield a row, because a failed read is an observation we keep.
    const s = stampFromResponse("<html>502 Bad Gateway</html>", URL_INPUT);
    expect(s.confidence).toBeNull();
    expect(s.product_returned).toBeNull();
    expect(s.billable).toBe(false);
    expect(s.cost_usd).toBe(0);
    expect(s.envelope_hash).toHaveLength(64);
  });

  it("distinguishes a parsed null product from an unparseable body", () => {
    // product_returned false means "the worker answered, with nothing".
    // product_returned null means "we could not tell". These must not collapse.
    expect(
      stampFromResponse(envelope({ product: null, confidence: 0.2 }), URL_INPUT).product_returned,
    ).toBe(false);
    expect(stampFromResponse("not json", URL_INPUT).product_returned).toBeNull();
  });

  it("treats a JSON body that is not an object without throwing", () => {
    expect(() => stampFromResponse("[]", URL_INPUT)).not.toThrow();
  });
});

describe("stampFromResponse: domain derivation", () => {
  it("uses the hostname for a url read", () => {
    expect(stampFromResponse(envelope(), URL_INPUT).domain).toBe("www.allbirds.com");
  });

  it("uses the gtin: sentinel for a barcode read", () => {
    expect(stampFromResponse(envelope(), { gtin: "8076800195057" }).domain).toBe("gtin:");
  });

  it("uses the name: sentinel for a fuzzy read", () => {
    expect(stampFromResponse(envelope(), { name: "Sony WH-1000XM5" }).domain).toBe("name:");
  });

  it("returns a null domain for an unparseable url rather than throwing", () => {
    expect(stampFromResponse(envelope(), { url: "notaurl" }).domain).toBeNull();
  });

  it("returns a null domain when no input is supplied", () => {
    expect(stampFromResponse(envelope(), {}).domain).toBeNull();
  });

  it("ignores a non-string url", () => {
    expect(stampFromResponse(envelope(), { url: 42 }).domain).toBeNull();
  });
});

describe("stampFromResponse: envelope hash", () => {
  it("is the sha256 of the exact response text", () => {
    const text = envelope();
    const expected = createHash("sha256").update(text).digest("hex");
    expect(stampFromResponse(text, URL_INPUT).envelope_hash).toBe(expected);
  });

  it("is stable across repeated calls with identical input", () => {
    const text = envelope();
    expect(stampFromResponse(text, URL_INPUT).envelope_hash).toBe(
      stampFromResponse(text, URL_INPUT).envelope_hash,
    );
  });

  it("differs when the body differs by a single character", () => {
    const a = stampFromResponse(envelope({ confidence: 0.9 }), URL_INPUT).envelope_hash;
    const b = stampFromResponse(envelope({ confidence: 0.8 }), URL_INPUT).envelope_hash;
    expect(a).not.toBe(b);
  });
});

describe("stampFromResponse: passthrough fields", () => {
  it("keeps validated attempt costs without recording a delivery or trusted fields", () => {
    const name = { name: "Allbirds 500 ml" };
    const inverted = sampleRead(URL_INPUT, { price: 32 });
    inverted.product!.price!.low = 48;
    for (const read of [
      sampleRead(name, { title: "Allbirds 2 L" }),
      sampleRead(URL_INPUT, { title: "Page unavailable", cached: true }),
      sampleRead(URL_INPUT, { title: "404 Page Not Found", cached: true }),
      sampleRead(URL_INPUT, { title: "503 Service Unavailable" }),
      inverted,
    ]) {
      const s = stampFromResponse(JSON.stringify(read), read.input);
      expect(s).toMatchObject({
        billable: false,
        product_returned: null,
        request_id: null,
        calibration_version: null,
        legibility_id: null,
        confidence: null,
        method: null,
        cost_usd: read.cost_usd,
        cached: read.cached,
      });
    }
    expect(stampFromResponse(envelope({ cost_usd: -1 }), URL_INPUT).cost_usd).toBe(0);
  });

  it("lifts request_id, calibration_version, cost and cached", () => {
    const s = stampFromResponse(JSON.stringify(sampleRead(URL_INPUT, { cached: true })), URL_INPUT);
    expect(s.request_id).toBe("req_abc");
    expect(s.calibration_version).toBe("iso-63-2026-07-05");
    expect(s.cost_usd).toBe(0.0002);
    expect(s.cached).toBe(true);
  });

  it("defaults cost to 0 and cached to false when absent", () => {
    const s = stampFromResponse(envelope({ cost_usd: undefined, cached: undefined }), URL_INPUT);
    expect(s.cost_usd).toBe(0);
    expect(s.cached).toBe(false);
  });

  it("nulls request_id and calibration_version when they are not strings", () => {
    const s = stampFromResponse(envelope({ request_id: 1, calibration_version: null }), URL_INPUT);
    expect(s.request_id).toBeNull();
    expect(s.calibration_version).toBeNull();
  });
});

describe("stampFromResponse: extraction method (A4)", () => {
  it("keeps a plain method token from the envelope", () => {
    const s = stampFromResponse(envelope(), URL_INPUT);
    expect(s.method).toBe("jsonld");
  });

  it("drops a method that is not a short plain token", () => {
    expect(stampFromResponse(JSON.stringify({ method: "has space" }), {}).method).toBeNull();
    expect(stampFromResponse(JSON.stringify({ method: "x".repeat(101) }), {}).method).toBeNull();
    expect(stampFromResponse(JSON.stringify({ method: 3 }), {}).method).toBeNull();
    expect(stampFromResponse("not json", {}).method).toBeNull();
  });
});

it("rejects malformed product values and out-of-range confidence at the billing boundary", () => {
  for (const product of [false, true, 42, "a name", [], {}, ["name"], undefined]) {
    const stamp = stampFromResponse(envelope({ product }), URL_INPUT);
    expect(stamp.billable).toBe(false);
    expect(stamp.product_returned).toBeNull();
  }
  for (const confidence of [-0.01, 1.01]) {
    const stamp = stampFromResponse(envelope({ confidence }), URL_INPUT);
    expect(stamp.confidence).toBeNull();
    expect(stamp.billable).toBe(false);
  }
});

it("a higher threshold can reject a candidate without charging the user", () => {
  const res = assessResponse(envelope({ product: null, confidence: 0.91 }), {
    ...URL_INPUT,
    min_confidence: 0.99,
  });
  expect(res.result.ok).toBe(true);
  expect(res.stamp).toMatchObject({ billable: false, product_returned: false, confidence: 0.91 });
});
it("a real product with a lower caller threshold remains nonbillable", () => {
  const res = assessResponse(envelope({ confidence: 0.69999 }), {
    ...URL_INPUT,
    min_confidence: 0,
  });
  expect(res.result.ok).toBe(true);
  expect(res.stamp).toMatchObject({ billable: false, product_returned: true, confidence: 0.69999 });
});
it("does not trust a named but unverified object, a failed status or a missing calibration", () => {
  for (const text of [
    JSON.stringify({ product: { title: "Shoe" }, confidence: 1 }),
    envelope({ calibration_version: null }),
  ]) {
    expect(stampFromResponse(text, URL_INPUT)).toMatchObject({
      request_id: null,
      product_returned: null,
      billable: false,
      confidence: null,
    });
  }
  expect(assessResponse(envelope(), URL_INPUT, 201).stamp).toMatchObject({
    billable: false,
    product_returned: null,
  });
});
