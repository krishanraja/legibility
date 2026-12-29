import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { query } from "@/test/query";

const h = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: h.from } }));

import {
  EVIDENCE_PRICE_CENTS,
  evidenceBillingReady,
  noteEvidencePlan,
  openEvidenceCheckout,
} from "./evidence-billing.server";

beforeEach(() => {
  h.from.mockReset().mockReturnValue(query({ status: 201, error: null }));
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

  it("records a plan from the webhook", async () => {
    await noteEvidencePlan("user", "active", "cus_1", "sub_1");
    await noteEvidencePlan("user", "canceled");
    expect(h.from).toHaveBeenCalled();
  });
});
