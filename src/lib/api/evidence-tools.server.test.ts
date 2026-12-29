import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureStatement } from "./capture-statement";
import { fingerprint } from "./seal";

const h = vi.hoisted(() => ({ get: vi.fn(), dispute: vi.fn() }));
vi.mock("./capture.server", () => ({ getCapture: h.get }));
vi.mock("./dispute-check.server", () => ({ handleDisputeCheck: h.dispute }));

import { handleDisputeRest, handleEvidenceGet, readEvidencePack } from "./evidence-tools.server";

const statement = captureStatement({
  id: "abcdefghijklmnopqrstuv",
  page: "https://shop.example/lamp",
  shop: "shop.example",
  page_kind: "product",
  source: "check",
  read_at: "2026-12-29T12:00:00.000Z",
  page_sha256: "b".repeat(64),
  seen: {
    title: "Lamp",
    price: "£60",
    stock: null,
    shipping: null,
    returns: null,
    checkout: null,
  },
  agent: {
    title: "Lamp",
    price: "60",
    stock: null,
    shipping: null,
    returns: null,
    checkout: null,
    currency: "GBP",
    availability: null,
  },
  robots: { allowed: true, detail: "allowed" },
  worker: null,
});

beforeEach(() => {
  h.get.mockReset();
  h.dispute.mockReset().mockResolvedValue(Response.json({ ok: true }));
});

describe("evidence tools", () => {
  it("refuses a bad id, a missing pack, and returns a kept pack", async () => {
    expect((await readEvidencePack("no")).status).toBe(422);
    expect((await readEvidencePack(1)).status).toBe(422);
    h.get.mockResolvedValue(null);
    expect((await readEvidencePack("abcdefghijklmnopqrstuv")).status).toBe(404);
    h.get.mockResolvedValue({
      id: "abcdefghijklmnopqrstuv",
      statement,
      sha256: fingerprint(statement),
      stamp: "c3RhbXA=",
      stamped_at: "2026-12-29T12:00:01.000Z",
    });
    const got = await readEvidencePack("abcdefghijklmnopqrstuv");
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({ page: "https://shop.example/lamp" });
    expect((await handleEvidenceGet("abcdefghijklmnopqrstuv")).status).toBe(200);
  });

  it("hands the dispute check through", async () => {
    const request = new Request("https://legibility.io/api/v1/dispute_check", { method: "POST" });
    expect((await handleDisputeRest(request)).status).toBe(200);
    expect(h.dispute).toHaveBeenCalledWith(request);
  });
});
