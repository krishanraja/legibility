import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { query } from "@/test/query";

const h = vi.hoisted(() => ({ seal: vi.fn(), from: vi.fn() }));
vi.mock("./capture.server", () => ({ sealCapture: h.seal }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: h.from } }));

import { namedRecord, runDailySeal, STARTER_SHOPS } from "./daily-seal.server";

beforeEach(() => {
  h.seal.mockReset();
  h.from.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("daily sealing", () => {
  it("holds fifty shops and stays off until the switch is on", async () => {
    expect(STARTER_SHOPS).toHaveLength(50);
    expect(await runDailySeal()).toEqual({ skipped: true, sealed: 0, failed: 0, shops: 50 });
    expect(h.seal).not.toHaveBeenCalled();
  });

  it("seals terms, then the homepage, and counts a shop that refused both", async () => {
    vi.stubEnv("LEGIBILITY_DAILY_SEAL", "on");
    h.seal.mockImplementation(async (url: string) =>
      url.includes("walmart")
        ? { ok: true }
        : url.includes("target.com/c")
          ? { ok: false }
          : url.includes("target.com")
            ? { ok: true }
            : { ok: false },
    );
    const report = await runDailySeal();
    expect(report.skipped).toBe(false);
    expect(report.sealed).toBeGreaterThan(0);
    expect(report.failed).toBeGreaterThan(0);
  });
});

describe("named shop results", () => {
  it("are empty while the switch is off", async () => {
    expect(await namedRecord()).toEqual([]);
    expect(h.from).not.toHaveBeenCalled();
  });

  it("are read only when the switch is on", async () => {
    vi.stubEnv("LEGIBILITY_NAMED_RECORD", "on");
    h.from.mockReturnValue(
      query({
        status: 200,
        data: [
          {
            id: "abcdefghijklmnopqrstuv",
            shop: "shop.example",
            page: "shop.example/returns",
            stamped_at: "2026-12-29T12:00:00.000Z",
          },
        ],
        error: null,
      }),
    );
    expect(await namedRecord()).toHaveLength(1);
  });
});
