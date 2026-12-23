import { afterEach, describe, expect, it, vi } from "vitest";
import {
  paymentRequirements,
  quote402,
  settlePayment,
  verifyPayment,
  x402Recipient,
} from "./x402.server";

/**
 * x402 is how an agent pays per call without holding a key. Both steps talk to an external
 * facilitator over the network, so every branch here is about what happens when that
 * facilitator misbehaves: unreachable, invalid, or refusing to settle. Getting any of
 * those wrong means either giving away a paid call or rejecting a valid payment.
 */

const PAYEE = `0x${"a1".repeat(20)}`;
const REQS = paymentRequirements("https://legibility.io/api/mcp", "read_product", PAYEE);

const PAYER = "0x" + "e1".repeat(20);
const AUTH = {
  from: PAYER,
  to: PAYEE,
  value: "10000",
  nonce: "0x" + "cd".repeat(32),
  validAfter: "0",
  validBefore: "1811111111",
};
const PAYMENT = {
  x402Version: 1,
  network: REQS.network,
  scheme: "exact",
  payload: { signature: "test-fixture-only", authorization: AUTH },
};
const PROOF = {
  success: true,
  payer: PAYER,
  network: REQS.network,
  transaction: "0x" + "ab".repeat(32),
};
const DECLINE = { success: false, payer: PAYER, network: REQS.network, transaction: "" };

/** Build a base64 X-PAYMENT header the way a real client would. */
function xPayment(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

/** Stub global fetch with a queue of JSON responses, one per call. */
function stubFetch(...responses: Array<unknown | Error>) {
  const calls: Array<{ url: string; body: unknown }> = [];
  let i = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) });
      const r = responses[i++];
      if (r instanceof Error) throw r;
      return r instanceof Response ? r : Response.json(r);
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("paymentRequirements", () => {
  it("returns the exact-scheme shape an x402 client expects", () => {
    expect(REQS).toMatchObject({
      scheme: "exact",
      mimeType: "application/json",
      maxTimeoutSeconds: 120,
      extra: { name: "USDC", version: "2" },
    });
  });

  it("carries the resource and description through", () => {
    const r = paymentRequirements("https://example.com/x", "a description", PAYEE);
    expect(r.resource).toBe("https://example.com/x");
    expect(r.description).toBe("a description");
    expect(r.payTo).toBe(PAYEE);
  });

  it("defaults to Base Sepolia testnet, never mainnet", () => {
    // Guards the kill-criteria decision to stay on testnet during beta. If this ever
    // reads "base", settlement is live and that must be a deliberate change.
    expect(REQS.network).toBe("base-sepolia");
  });

  it("defaults the price to 0.01 USDC in atomic units", () => {
    expect(REQS.maxAmountRequired).toBe("10000");
  });
});

describe("x402Recipient", () => {
  it("is off until a real address is configured", () => {
    expect(x402Recipient({})).toBeNull();
    expect(x402Recipient({ X402_RECIPIENT: "  " })).toBeNull();
    expect(x402Recipient({ X402_RECIPIENT: `0x${"0".repeat(40)}` })).toBeNull();
    expect(x402Recipient({ X402_RECIPIENT: "0x1234" })).toBeNull();
    expect(x402Recipient({ X402_RECIPIENT: ` ${PAYEE} ` })).toBe(PAYEE);
  });

  it("reads the process environment by default", () => {
    vi.stubEnv("X402_RECIPIENT", PAYEE);
    expect(x402Recipient()).toBe(PAYEE);
    vi.unstubAllEnvs();
  });
});

describe("quote402", () => {
  it("wraps the requirements in the discovery envelope", () => {
    const q = quote402(REQS);
    expect(q.x402Version).toBe(1);
    expect(q.accepts).toHaveLength(1);
    expect(q.accepts[0]).toEqual(REQS);
  });

  it("mentions both payment routes in the error string", () => {
    // An agent reads this to work out how to proceed, so it must name the key path too.
    expect(quote402(REQS).error).toContain("lgk_");
    expect(quote402(REQS).error).toContain("X-PAYMENT");
  });

  it("merges extra fields without clobbering the envelope", () => {
    const q = quote402(REQS, { hint: "top up" }) as Record<string, unknown>;
    expect(q.hint).toBe("top up");
    expect(q.x402Version).toBe(1);
  });
});

describe("verifyPayment", () => {
  it("rejects a header that is not valid base64 JSON, without calling the facilitator", async () => {
    const calls = stubFetch();
    for (const header of ["!!!not-base64!!!", ""]) {
      expect(await verifyPayment(header, REQS)).toEqual({
        ok: false,
        malformed: true,
        reason: "malformed X-PAYMENT header",
      });
    }
    expect(calls).toHaveLength(0);
  });

  it("asks only the verify endpoint, so no money moves", async () => {
    const calls = stubFetch({ isValid: true, payer: PAYER });
    expect(await verifyPayment(xPayment(PAYMENT), REQS)).toEqual({
      ok: true,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("/verify");
    expect(calls[0].body).toEqual({
      x402Version: 1,
      paymentPayload: PAYMENT,
      paymentRequirements: REQS,
    });
  });

  it("returns the facilitator's reason when the payment is invalid", async () => {
    stubFetch({ isValid: false, invalidReason: "insufficient_balance" }, { isValid: false });
    expect(await verifyPayment(xPayment(PAYMENT), REQS)).toEqual({
      ok: false,
      reason: "insufficient_balance",
    });
    expect((await verifyPayment(xPayment(PAYMENT), REQS)).reason).toBe("payment not valid");
  });

  it("reports an unreachable endpoint rather than throwing", async () => {
    stubFetch(new Error("network down"));
    expect(await verifyPayment(xPayment(PAYMENT), REQS)).toEqual({
      ok: false,
      reason: "facilitator verify unreachable",
      unavailable: true,
    });
  });
});

describe("settlePayment", () => {
  it("returns a base64 settlement proof on success", async () => {
    const proof = PROOF;
    const calls = stubFetch(proof);
    const res = await settlePayment(xPayment(PAYMENT), REQS);
    expect(res.ok).toBe(true);
    expect(JSON.parse(Buffer.from(res.settleHeader!, "base64").toString("utf8"))).toEqual(proof);
    expect(calls[0].url).toContain("/settle");
    expect(calls[0].body).toEqual({
      x402Version: 1,
      paymentPayload: PAYMENT,
      paymentRequirements: REQS,
    });
  });

  it("returns the facilitator's reason when settlement fails", async () => {
    stubFetch({ ...DECLINE, errorReason: "tx_reverted" }, DECLINE);
    expect(await settlePayment(xPayment(PAYMENT), REQS)).toEqual({
      ok: false,
      reason: "tx_reverted",
    });
    expect((await settlePayment(xPayment(PAYMENT), REQS)).reason).toBe("settlement failed");
  });

  it("reports an unreachable endpoint rather than throwing", async () => {
    stubFetch(new Error("network down"));
    expect(await settlePayment(xPayment(PAYMENT), REQS)).toEqual({
      ok: false,
      reason: "facilitator settle unreachable",
      uncertain: true,
    });
  });
});

describe("only complete, matching confirmations", () => {
  it.each([
    {},
    { ...PAYMENT, scheme: "other" },
    { ...PAYMENT, network: "unknown" },
    { ...PAYMENT, x402Version: 2 },
    { ...PAYMENT, payload: { ...PAYMENT.payload, signature: "" } },
    ...[
      { value: "20000" },
      { value: "0" },
      { from: "0x" + "0".repeat(40) },
      { from: "wrong" },
      { to: PAYER },
      { nonce: "0xab" },
      { validBefore: "bad" },
      { validAfter: "-20" },
    ].map((changes) => ({
      ...PAYMENT,
      payload: { ...PAYMENT.payload, authorization: { ...AUTH, ...changes } },
    })),
  ])(
    "a misdirected or malformed payment cannot reach either operation, case %#",
    async (invalid) => {
      const calls = stubFetch({ isValid: true, payer: PAYER }, PROOF);
      expect((await verifyPayment(xPayment(invalid), REQS)).ok).toBe(false);
      expect((await settlePayment(xPayment(invalid), REQS)).ok).toBe(false);
      expect(calls).toEqual([]);
    },
  );

  it("rejects corrupted, padded-out, oversized or partial headers", async () => {
    const calls = stubFetch();
    for (const bad of [
      xPayment(PAYMENT) + "!",
      xPayment(PAYMENT) + " ",
      "c".repeat(16384),
      xPayment(null),
      "QQ==",
    ]) {
      expect((await verifyPayment(bad, REQS)).ok).toBe(false);
    }
    expect(calls).toEqual([]);
  });
  it("uses a real boolean and requires the verified payer", async () => {
    const tests = [
      { isValid: "false", payer: PAYER },
      { isValid: true },
      { isValid: true, payer: PAYEE },
      { isValid: true, payer: PAYER, invalidReason: "insufficient_funds" },
      { isValid: true, payer: 23 },
      null,
      [],
      "ok",
      new Response("bad"),
      Response.json({ isValid: true, payer: PAYER }, { status: 503 }),
      Response.json({ isValid: true, payer: PAYER, extra: "x".repeat(20000) }),
    ];
    stubFetch(...tests);
    for (const _ of tests) {
      expect(await verifyPayment(xPayment(PAYMENT), REQS)).toMatchObject({
        ok: false,
        unavailable: true,
      });
    }
  });
  it("keeps upstream error details out of responses and records", async () => {
    stubFetch(
      { isValid: false, invalidReason: "private detail" },
      { ...DECLINE, errorReason: "private detail" },
      { isValid: false, invalidReason: 99 },
    );
    expect((await verifyPayment(xPayment(PAYMENT), REQS)).reason).toBe("payment not valid");
    expect((await settlePayment(xPayment(PAYMENT), REQS)).reason).toBe("settlement failed");
    expect((await verifyPayment(xPayment(PAYMENT), REQS)).reason).toBe("payment not valid");
  });
  it("a missing or inconsistent proof is uncertain, never a reason to take a new payment", async () => {
    const tests = [
      { success: true },
      null,
      Response.json(PROOF, { status: 502 }),
      new Response("bad"),
      ...[
        { success: "false" },
        { transaction: "0xdeadbeef" },
        { transaction: "" },
        { network: "other" },
        { payer: PAYEE },
        { payer: undefined },
        { success: false },
        { errorReason: "tx_reverted" },
        { success: 0 },
        { success: false, transaction: null },
      ].map((changes) => ({ ...PROOF, ...changes })),
    ];
    stubFetch(...tests);
    for (const _ of tests) {
      expect(await settlePayment(xPayment(PAYMENT), REQS)).toMatchObject({
        ok: false,
        uncertain: true,
      });
    }
  });
  it("limits the returned proof to standard fields and forbids redirects", async () => {
    const upper = "0x" + PAYER.slice(2).toUpperCase();
    stubFetch(
      { isValid: true, payer: upper },
      { ...PROOF, payer: upper, detail: "private detail" },
    );
    expect(await verifyPayment(xPayment(PAYMENT), REQS)).toEqual({ ok: true });
    const settled = await settlePayment(xPayment(PAYMENT), REQS);
    expect(JSON.parse(Buffer.from(settled.settleHeader!, "base64").toString())).toEqual({
      ...PROOF,
      payer: upper,
    });
    for (const [, config] of vi.mocked(fetch).mock.calls) {
      expect(config).toMatchObject({ method: "POST", redirect: "error", cache: "no-store" });
      expect(config?.signal).toBeDefined();
    }
  });
});
