import { beforeEach, describe, expect, it, vi } from "vitest";
import { FOUNDING_LIMITS, REFUSALS } from "@/lib/api/founding";
import { reserveFoundingRun, closeFoundingRun } from "./founding-runs.server";

const h = vi.hoisted(() => ({
  claim: vi.fn(),
  close: vi.fn(),
  lookup: vi.fn(),
  where: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("./client.server", () => ({
  supabaseAdmin: {
    rpc: (name: string, args: unknown) => ({
      retry: (enabled: boolean) => {
        h.rpc(name, args, enabled);
        return name === "claim_founding_run" ? h.claim(args) : h.close(args);
      },
    }),
    from: (table: string) => ({
      select: (fields: string) => ({
        eq: (column: string, id: string) => ({
          retry: (enabled: boolean) => {
            h.where(table, fields, column, id, enabled);
            return h.lookup(id);
          },
        }),
      }),
    }),
  },
}));
const hash = "e".repeat(64);
const ok = (row: unknown) => ({ status: 200, error: null, data: [row] });
const denied = (reason: string) => ok({ allowed: false, reason, run_id: null });
const runId = crypto.randomUUID();
const done = { id: runId, status: "done", cost_usd: 0.003 };
const held = ok({ ...done, status: "pending", cost_usd: 0 });
const lost = () => {
  throw new Error("lost");
};
beforeEach(() => vi.resetAllMocks());

describe("admitting free tests", () => {
  it("only dispatches a confirmed, single, matching attempt", async () => {
    h.claim.mockImplementation(({ _attempt_id }) =>
      ok({ allowed: true, reason: "ok", run_id: _attempt_id }),
    );
    const first = await reserveFoundingRun(hash, "shop.example");
    if (!first.ok) throw Error("expected admission");
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/);
    const l = FOUNDING_LIMITS;
    expect(h.rpc).toHaveBeenCalledWith(
      "claim_founding_run",
      {
        _attempt_id: first.id,
        _domain: "shop.example",
        _ip_hash: hash,
        _per_ip: l.perIpPerDay,
        _per_domain: l.perDomainPerDay,
        _per_day: l.runsPerDay,
        _cost_ceiling_usd: l.costCeilingUsdPerDay,
      },
      false,
    );
    expect(await reserveFoundingRun(hash, null)).not.toEqual(first);
    expect(h.close).not.toHaveBeenCalled();
  });
  it.each([
    "ip_limit",
    "domain_limit",
    "daily_runs",
    "cost_ceiling",
    "busy",
    "duplicate",
    "unknown",
    "toString",
  ] as const)("does not touch a denied %s receipt", async (reason) => {
    h.claim.mockReturnValue(denied(reason));
    const message = Object.hasOwn(REFUSALS, reason)
      ? REFUSALS[reason as keyof typeof REFUSALS]
      : REFUSALS.paused;
    expect(await reserveFoundingRun(hash, null)).toEqual({ ok: false, message });
    expect(h.close).not.toHaveBeenCalled();
  });
  it.each([
    "error",
    "lost",
    "provisional",
    "foreign",
    "conflict",
    "string",
    "missing",
    "empty",
    "many",
    "object",
  ])("closes only its own unstarted attempt on %s", async (kind) => {
    h.claim.mockImplementation(({ _attempt_id }) => {
      const row = { allowed: true, reason: "ok", run_id: _attempt_id };
      switch (kind) {
        case "error":
          return { ...ok(row), error: {} };
        case "lost":
          return lost();
        case "provisional":
          return { ...ok(row), status: 202 };
        case "foreign":
          return ok({ ...row, run_id: runId });
        case "conflict":
          return ok({ ...row, reason: "busy" });
        case "string":
          return ok({ ...row, allowed: "yes" });
        case "missing":
          return ok(null);
        case "empty":
          return { ...ok(row), data: [] };
        case "many":
          return { ...ok(row), data: [row, row] };
        default:
          return { ...ok(row), data: { "0": row, length: 1 } };
      }
    });
    h.lookup.mockImplementation((id) => ok({ id, status: "failed", cost_usd: 0 }));
    expect(await reserveFoundingRun(hash, null)).toEqual({ ok: false, message: REFUSALS.paused });
    const id = h.claim.mock.calls[0][0]._attempt_id;
    expect(id).not.toBe(runId);
    expect(h.claim).toHaveBeenCalledTimes(1);
    expect(h.close).toHaveBeenCalledExactlyOnceWith({
      _run_id: id,
      _status: "failed",
      _cost_usd: 0,
    });
  });
});

describe("closing free tests", () => {
  it.each([null, -0.01, 1.000001, NaN, Infinity])(
    "keeps missing or invalid estimate %s pending",
    async (cost) => {
      expect(await closeFoundingRun(runId, "failed", cost)).toBe(false);
      expect(h.rpc).not.toHaveBeenCalled();
    },
  );
  it.each([
    [0, 0],
    [0.003, 0.003],
    [0.00000001, 0.000001],
    [0.0000015, 0.000002],
    [0.0071234, 0.007124],
    [0.9999999, 1],
    [1, 1],
  ])("rounds the cost %s up to %s for a failed attempt", async (cost, estimate) => {
    h.lookup.mockReturnValue(ok({ id: runId, status: "failed", cost_usd: estimate }));
    expect(await closeFoundingRun(runId, "failed", cost)).toBe(true);
    expect(h.rpc).toHaveBeenCalledExactlyOnceWith(
      "complete_founding_run",
      { _run_id: runId, _status: "failed", _cost_usd: estimate },
      false,
    );
    expect(h.where).toHaveBeenCalledExactlyOnceWith(
      "founding_runs",
      "id,status,cost_usd",
      "id",
      runId,
      false,
    );
  });
  it("recovers an exact committed receipt after a lost acknowledgement", async () => {
    h.close.mockImplementation(lost);
    h.lookup.mockReturnValue(ok(done));
    expect(await closeFoundingRun(runId, "done", 0.003)).toBe(true);
    expect(h.close).toHaveBeenCalledTimes(1);
  });
  it.each([true, false])(
    "retries just one pending receipt, second write succeeded = %s",
    async (settles) => {
      h.close.mockReturnValue({ status: 503 });
      h.lookup.mockReturnValueOnce(held).mockReturnValue(settles ? ok(done) : held);
      expect(await closeFoundingRun(runId, "done", 0.003)).toBe(settles);
      expect(h.close).toHaveBeenCalledTimes(2);
      expect(h.close.mock.calls[0]).toEqual(h.close.mock.calls[1]);
      expect(h.lookup).toHaveBeenCalledTimes(2);
      expect(h.claim).not.toHaveBeenCalled();
    },
  );
  it.each([
    ok(null),
    ok({ ...done, id: "another" }),
    ok({ ...done, status: "failed" }),
    ok({ ...done, cost_usd: 0 }),
    ok({ ...done, cost_usd: "0.003" }),
    { ...ok(done), error: {} },
    { ...ok(done), status: 202 },
    { ...ok(done), data: [] },
    { ...ok(done), data: [done, done] },
    { ...ok(done), data: { 0: done, length: 1 } },
    null,
  ])("withholds the report on an inconclusive readback %#", async (reply) => {
    h.close.mockReturnValue({ status: 204, error: null });
    h.lookup.mockReturnValue(reply);
    expect(await closeFoundingRun(runId, "done", 0.003)).toBe(false);
    expect(h.close).toHaveBeenCalledTimes(1);
  });
  it("keeps the report private when the ledger cannot be read", async () => {
    h.lookup.mockImplementation(lost);
    expect(await closeFoundingRun(runId, "done", 0.003)).toBe(false);
    expect(h.close).toHaveBeenCalledTimes(1);
  });
});
