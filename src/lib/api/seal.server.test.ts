import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { query } from "@/test/query";
import { sampleRead } from "@/test/worker-response";
import { fingerprint } from "./seal";

const h = vi.hoisted(() => ({
  principal: vi.fn(),
  stamp: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/api-keys.server", () => ({ validateApiKey: h.principal }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: h.from, rpc: h.rpc },
}));
vi.mock("./outside-clock", () => ({ stampText: h.stamp }));

import { coverReads, getReceipt, handleSealPage, receiptUrl, sealRead } from "./seal.server";

const user = "9f0c6d0e-6f0b-4a5e-8a34-2a7a5f9f6a11";
const at = "2026-12-25T15:00:00.000Z";
const good = {
  page: "https://shop.example/lamp?utm_source=x",
  title: "Brass lamp",
  seen_at: "2026-12-25T14:59:58.000Z",
  price: "£60.00",
  was: "£80.00",
  words: ["Save 25% today"],
  files: [{ name: "screen.png", bytes: 1200, sha256: "a".repeat(64) }],
  tool: "legibility-button/1.0",
};
const send = (body: unknown = good, headers: Record<string, string> = {}) =>
  handleSealPage(
    new Request("https://legibility.io/api/v1/seal_page", {
      method: "POST",
      headers: { authorization: "Bearer lgk_test", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const inserted: Record<string, unknown>[] = [];
let own: unknown, stored: unknown, today: unknown;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  inserted.length = 0;
  own = { status: 200, data: [{ account_id: user }], error: null };
  stored = { status: 201, error: null };
  today = { count: 0, error: null };
  h.principal.mockReset().mockResolvedValue({ userId: user, keyId: "k" });
  h.stamp.mockReset().mockResolvedValue({ reply: "c3RhbXA=", at });
  h.rpc.mockReset();
  h.from.mockReset().mockImplementation((table: string) => {
    if (table === "internal_accounts") return query(own);
    return {
      select: () => query(today),
      insert: (row: Record<string, unknown>) => {
        inserted.push(row);
        return query(stored);
      },
    };
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sealing a page from the browser button", () => {
  it("stamps the statement first, then keeps it, and gives everything needed to check it", async () => {
    const response = await send();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body).toMatchObject({ url: receiptUrl(body.id), sealed_at: at, stamp: "c3RhbXA=" });
    expect(body.sha256).toBe(fingerprint(body.statement));
    expect(h.stamp).toHaveBeenCalledWith(body.statement);
    expect(JSON.parse(body.statement)).toMatchObject({
      kind: "page",
      id: body.id,
      page: "https://shop.example/lamp",
      price: "£60.00",
      was: "£80.00",
      words: ["Save 25% today"],
    });
    expect(inserted).toEqual([
      expect.objectContaining({ id: body.id, user_id: user, stamp: "c3RhbXA=", stamped_at: at }),
    ]);
  });

  it("keeps at most 200 seals a day for one account, and asks no clock after that", async () => {
    today = { count: 199, error: null };
    expect((await send()).status).toBe(200);
    today = { count: 200, error: null };
    const full = await send();
    expect(full.status).toBe(429);
    expect((await full.json()).message).toContain("200 pages");
    today = { count: null, error: {} };
    expect((await send()).status).toBe(503);
    today = { count: null, error: null };
    expect((await send()).status).toBe(503);
    expect(h.stamp).toHaveBeenCalledTimes(1);
  });

  it("asks for a key", async () => {
    h.principal.mockResolvedValue(null);
    expect((await send()).status).toBe(401);
    await send(good, { authorization: "Basic x" });
    expect(h.principal).toHaveBeenLastCalledWith(null, expect.anything());
  });

  it("is open only to Legibility's own accounts until its switch is on", async () => {
    own = { status: 200, data: [], error: null };
    const response = await send();
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "not_open" });
    vi.stubEnv("LEGIBILITY_SEALS", "on");
    expect((await send()).status).toBe(200);
  });

  it("slows a caller down", async () => {
    vi.stubEnv("LEGIBILITY_SEALS", "on");
    h.principal.mockResolvedValue({ userId: "somebody-quick", keyId: "k" });
    const answers = [];
    for (let i = 0; i < 31; i++) answers.push(await send("{"));
    expect(answers[29].status).toBe(400);
    expect(answers[30].status).toBe(429);
    expect(Number(answers[30].headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("refuses a page it should not hold, and seals nothing", async () => {
    expect((await send("{")).status).toBe(400);
    for (const change of [
      { page: "http://localhost/basket" },
      { page: "https://shop.example/account?token=abc" },
      { title: "Signed in as someone@shop.example" },
      { files: [] },
      { html: "<p>the page</p>" },
    ])
      expect((await send({ ...good, ...change })).status).toBe(422);
    expect(h.stamp).not.toHaveBeenCalled();
  });

  it("never says sealed when the clock or the store did not answer", async () => {
    h.stamp.mockRejectedValueOnce(new Error("The clock did not answer."));
    expect(await (await send()).json()).toMatchObject({ error: "clock_unavailable" });
    h.stamp.mockRejectedValueOnce("odd");
    expect((await send()).status).toBe(503);
    expect(inserted).toEqual([]);
    for (const answer of [
      { status: 500, error: { code: "XX000" } },
      { status: 202, error: null },
    ]) {
      stored = answer;
      expect(await (await send()).json()).toMatchObject({ error: "not_kept" });
    }
  });
});

describe("the receipt with a product read", () => {
  const read = sampleRead({ url: "https://shop.example/products/wool" }, { price: 60 });

  it("is off until its switch is on", async () => {
    expect(await sealRead(read, user)).toBeNull();
    expect(inserted).toEqual([]);
  });

  it("says what was read, and is kept without waiting for the clock", async () => {
    vi.stubEnv("LEGIBILITY_READ_RECEIPTS", "on");
    const receipt = await sealRead(read, null);
    expect(receipt?.sha256).toBe(fingerprint(receipt!.statement));
    expect(JSON.parse(receipt!.statement)).toMatchObject({
      kind: "read",
      page: "https://shop.example/products/wool",
      title: "Wool Runner",
      answer_sha256: fingerprint(JSON.stringify(read)),
    });
    expect(inserted[0]).toMatchObject({ kind: "read", user_id: null });
    expect(inserted[0]).not.toHaveProperty("stamp");
    expect(h.stamp).not.toHaveBeenCalled();
  });

  it("names the page a barcode was read from, and gives none without a product or a page", async () => {
    vi.stubEnv("LEGIBILITY_READ_RECEIPTS", "on");
    const barcode = sampleRead({ gtin: "8076800195057" });
    barcode.sources[0].url = "https://facts.example/8076800195057";
    expect(JSON.parse((await sealRead(barcode, user))!.statement).page).toBe(
      "https://facts.example/8076800195057",
    );
    expect(await sealRead({ ...barcode, sources: [] }, user)).toBeNull();
    expect(await sealRead({ ...read, product: null }, user)).toBeNull();
  });

  it("never costs anybody their read", async () => {
    vi.stubEnv("LEGIBILITY_READ_RECEIPTS", "on");
    for (const answer of [
      { status: 500, error: { code: "XX000" } },
      { status: 202, error: null },
      new Error("timeout"),
    ]) {
      stored = answer;
      expect(await sealRead(read, user)).toBeNull();
    }
  });
});

describe("the daily stamp over the reads", () => {
  it("stamps the waiting list and says how many it covered", async () => {
    h.rpc
      .mockResolvedValueOnce({ data: "a\nb\n", error: null })
      .mockResolvedValueOnce({ data: 2, error: null });
    expect(await coverReads()).toBe(2);
    expect(h.stamp).toHaveBeenCalledWith("a\nb\n");
    expect(h.rpc).toHaveBeenLastCalledWith("close_seal_list", {
      _list: "a\nb\n",
      _stamp: "c3RhbXA=",
      _stamped_at: at,
    });
  });

  it("does nothing when nothing waits, and says when it could not", async () => {
    h.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await coverReads()).toBe(0);
    h.rpc.mockResolvedValueOnce({ data: null, error: {} });
    await expect(coverReads()).rejects.toThrow("could not be listed");
    h.rpc
      .mockResolvedValueOnce({ data: "a\n", error: null })
      .mockResolvedValueOnce({ data: null, error: {} });
    await expect(coverReads()).rejects.toThrow("could not be kept");
  });
});

describe("reading a receipt", () => {
  const id = "A".repeat(22);
  const statement = JSON.stringify({
    kind: "page",
    received_at: at,
    ...good,
    note: "n",
  });
  const row = { id, statement, sha256: fingerprint(statement), stamp: null, stamped_at: null };
  const answer = (rows: unknown[]) =>
    h.from.mockImplementation(() => query({ status: 200, data: rows, error: null }));

  it("gives the stamp over the statement, over a list, or none yet", async () => {
    answer([{ ...row, stamp: "own", stamped_at: at, seal_lists: null }]);
    expect(await getReceipt(id)).toMatchObject({
      says: { kind: "page", title: "Brass lamp" },
      stamp: { reply: "own", at, list: null },
    });
    answer([{ ...row, seal_lists: { list: "x\n", stamp: "tsr", stamped_at: at } }]);
    expect((await getReceipt(id))?.stamp).toEqual({ reply: "tsr", at, list: "x\n" });
    answer([{ ...row, seal_lists: null }]);
    expect((await getReceipt(id))?.stamp).toBeNull();
  });

  it("finds nothing for another number, without asking the database for a badly formed one", async () => {
    answer([]);
    expect(await getReceipt(id)).toBeNull();
    h.from.mockClear();
    expect(await getReceipt("../x")).toBeNull();
    expect(h.from).not.toHaveBeenCalled();
  });
});
