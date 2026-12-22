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
      return { json: async () => r } as Response;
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
        reason: "malformed X-PAYMENT header",
      });
    }
    expect(calls).toHaveLength(0);
  });

  it("asks only the verify endpoint, so no money moves", async () => {
    const calls = stubFetch({ isValid: true });
    expect(await verifyPayment(xPayment({ sig: "0xfeed", from: "0xabc" }), REQS)).toEqual({
      ok: true,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("/verify");
    expect(calls[0].body).toEqual({
      x402Version: 1,
      paymentPayload: { sig: "0xfeed", from: "0xabc" },
      paymentRequirements: REQS,
    });
  });

  it("returns the facilitator's reason when the payment is invalid", async () => {
    stubFetch({ isValid: false, invalidReason: "insufficient_balance" }, { isValid: false });
    expect(await verifyPayment(xPayment({}), REQS)).toEqual({
      ok: false,
      reason: "insufficient_balance",
    });
    expect((await verifyPayment(xPayment({}), REQS)).reason).toBe("payment not valid");
  });

  it("reports an unreachable endpoint rather than throwing", async () => {
    stubFetch(new Error("network down"));
    expect(await verifyPayment(xPayment({}), REQS)).toEqual({
      ok: false,
      reason: "facilitator verify unreachable",
    });
  });
});

describe("settlePayment", () => {
  it("returns a base64 settlement proof on success", async () => {
    const proof = { success: true, transaction: "0xdeadbeef", network: "base-sepolia" };
    const calls = stubFetch(proof);
    const res = await settlePayment(xPayment({ sig: "0xabc" }), REQS);
    expect(res.ok).toBe(true);
    expect(JSON.parse(Buffer.from(res.settleHeader!, "base64").toString("utf8"))).toEqual(proof);
    expect(calls[0].url).toContain("/settle");
    expect(calls[0].body).toEqual({
      x402Version: 1,
      paymentPayload: { sig: "0xabc" },
      paymentRequirements: REQS,
    });
  });

  it("returns the facilitator's reason when settlement fails", async () => {
    stubFetch({ success: false, errorReason: "tx_reverted" }, { success: false });
    expect(await settlePayment(xPayment({}), REQS)).toEqual({ ok: false, reason: "tx_reverted" });
    expect((await settlePayment(xPayment({}), REQS)).reason).toBe("settlement failed");
  });

  it("reports an unreachable endpoint rather than throwing", async () => {
    stubFetch(new Error("network down"));
    expect(await settlePayment(xPayment({}), REQS)).toEqual({
      ok: false,
      reason: "facilitator settle unreachable",
    });
  });
});
