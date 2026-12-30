import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { query } from "@/test/query";

const h = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: h.from } }));

import {
  EVIDENCE_PRICE_CENTS,
  evidenceBillingReady,
  evidencePlan,
  evidenceState,
  keepEvidencePlan,
  openEvidenceCheckout,
} from "./evidence-billing.server";

beforeEach(() => {
  h.from.mockReset().mockReturnValue(query({ data: null, error: null }));
  vi.stubEnv("LEGIBILITY_EVIDENCE_BILLING", "");
  vi.stubEnv("STRIPE_EVIDENCE_PRICE_ID", "");
  vi.stubEnv("STRIPE_SECRET_KEY", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the evidence subscription", () => {
  it("stays closed without the switch, the price and the secret", async () => {
    expect(evidenceBillingReady()).toBe(false);
    expect((await openEvidenceCheckout("user")).state).toBe("unavailable");
    vi.stubEnv("LEGIBILITY_EVIDENCE_BILLING", "on");
    delete process.env.STRIPE_EVIDENCE_PRICE_ID;
    delete process.env.STRIPE_SECRET_KEY;
    expect(evidenceBillingReady()).toBe(false);
    vi.stubEnv("STRIPE_EVIDENCE_PRICE_ID", "price_evidence");
    expect(evidenceBillingReady()).toBe(false);
    vi.stubEnv("STRIPE_EVIDENCE_PRICE_ID", "price_evidence");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
    expect(evidenceBillingReady()).toBe(true);
  });

  it("opens a verified 299 dollar session and refuses a bad one", async () => {
    vi.stubEnv("LEGIBILITY_EVIDENCE_BILLING", "on");
    vi.stubEnv("STRIPE_EVIDENCE_PRICE_ID", "price_evidence");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          id: "cs_test_1",
          url: "https://checkout.stripe.com/c/pay/cs_test_1",
          amount_subtotal: EVIDENCE_PRICE_CENTS,
          currency: "usd",
        }),
      ),
    );
    expect(await openEvidenceCheckout("user", "a@example.com")).toMatchObject({ state: "open" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no", { status: 400 })),
    );
    expect((await openEvidenceCheckout("user")).state).toBe("unavailable");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ id: "nope" })),
    );
    expect((await openEvidenceCheckout("user")).state).toBe("unavailable");
  });

  const held = {
    status: "active" as const,
    stripe_customer_id: "cus_1",
    stripe_subscription_id: "sub_1",
    updated_at: "2026-12-30T00:00:00Z",
  };
  const finds = (data: unknown, error: unknown = null) =>
    h.from.mockReturnValue(query({ data, error }));

  it("tells the billing screen what is open, held and manageable", async () => {
    expect(await evidenceState("user")).toEqual({ open: false, status: null, manageable: false });
    finds(held);
    expect(await evidenceState("user")).toEqual({
      open: false,
      status: "active",
      manageable: true,
    });
    finds(null, { message: "down" });
    await expect(evidencePlan("user")).rejects.toThrow(/could not be read/);
  });

  it("never sells a second subscription, and reuses a returning customer", async () => {
    vi.stubEnv("LEGIBILITY_EVIDENCE_BILLING", "on");
    vi.stubEnv("STRIPE_EVIDENCE_PRICE_ID", "price_evidence");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
    const send = vi.fn(
      async (..._args: [string, RequestInit]) => new Response(null, { status: 400 }),
    );
    vi.stubGlobal("fetch", send);
    for (const status of ["active", "past_due"]) {
      finds({ ...held, status });
      expect(await openEvidenceCheckout("user")).toMatchObject({
        message: "This account already has the evidence subscription.",
      });
    }
    expect(send).not.toHaveBeenCalled();
    finds({ ...held, status: "canceled" });
    await openEvidenceCheckout("user", "a@example.com");
    const sent = send.mock.calls[0]![1];
    expect((sent.body as URLSearchParams).get("customer")).toBe("cus_1");
    expect((sent.body as URLSearchParams).has("customer_email")).toBe(false);
    expect((sent.headers as Record<string, string>)["Idempotency-Key"]).toMatch(
      /^evidence-user-sub_1-/,
    );
  });

  describe("what a payment notice changes", () => {
    const now = {
      user_id: "user",
      customer: "cus_1",
      subscription: "sub_1",
      status: "active",
      price: "price_evidence",
    };
    let steps: unknown[][];
    const answers = (data: unknown, error: unknown = null) => {
      steps = [];
      h.from.mockImplementation(() => query({ data, error }, steps));
    };
    const keep = (before: typeof held | null | object, change = {}) =>
      keepEvidencePlan(
        before as Parameters<typeof keepEvidencePlan>[0],
        { ...now, ...change },
        AbortSignal.timeout(1000),
      );
    beforeEach(() => vi.stubEnv("STRIPE_EVIDENCE_PRICE_ID", "price_evidence"));

    it("keeps a first paid subscription", async () => {
      answers([{ status: "active" }]);
      await keep(null);
      expect(steps[0]).toEqual([
        "insert",
        expect.objectContaining({ user_id: "user", status: "active", stripe_customer_id: "cus_1" }),
      ]);
    });

    it("changes only the row it read, so a slower notice cannot undo a newer one", async () => {
      answers([{ status: "past_due" }]);
      await keep(held, { status: "past_due" });
      expect(steps).toContainEqual(["eq", "updated_at", held.updated_at]);
      answers([]);
      await expect(keep(held)).rejects.toThrow(/not kept/);
      answers(null, { message: "down" });
      await expect(keep(held)).rejects.toThrow(/not kept/);
      answers([{ status: "canceled" }]);
      await expect(keep(held)).rejects.toThrow(/not kept/);
    });

    it("never counts a trial or an unknown state as paid", async () => {
      answers([{ status: "incomplete" }]);
      await keep(null, { trial: true });
      await keep(null, { status: "incomplete" });
    });

    it("refuses another price, except to record an ending", async () => {
      answers([{ status: "canceled" }]);
      await expect(keep(null, { price: "price_other" })).rejects.toThrow(/price/);
      await keep(held, { status: "canceled", price: undefined });
    });

    it("treats an ending as final and ignores news of an older subscription", async () => {
      answers([{ status: "active" }]);
      await keep({ ...held, status: "canceled" });
      await keep(held, { subscription: "sub_0", status: "canceled" });
      expect(steps).toEqual([]);
      await expect(keep(held, { subscription: "sub_2" })).rejects.toThrow(/Two live/);
      await keep({ ...held, status: "canceled" }, { subscription: "sub_2" });
      await keep({ ...held, status: "incomplete" }, { subscription: "sub_2" });
      expect(steps.filter(([step]) => step === "update")).toHaveLength(2);
    });
  });
});
