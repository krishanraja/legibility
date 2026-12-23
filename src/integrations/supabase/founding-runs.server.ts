import { supabaseAdmin } from "./client.server";
import { FOUNDING_LIMITS, REFUSALS, refusalFor } from "@/lib/api/founding";

// The void completion RPC is idempotent, even for an already closed
// attempt. Only a matching ledger row can confirm the result. Retry a
// still-pending write once. Never repeat extraction or release an unknown cost.
export async function closeFoundingRun(
  runId: string,
  status: "done" | "failed",
  cost: number | null,
) {
  if (cost === null || !Number.isFinite(cost) || cost < 0 || cost > 1) return false;
  const rounded = Math.round(cost * 1_000_000);
  const estimate = (rounded + Number(rounded / 1_000_000 < cost)) / 1_000_000;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await supabaseAdmin
        .rpc("complete_founding_run", {
          _run_id: runId,
          _status: status,
          _cost_usd: estimate,
        })
        .retry(false);
    } catch {
      // The write may already have committed.
    }
    try {
      const checked = await supabaseAdmin
        .from("founding_runs")
        .select("id,status,cost_usd")
        .eq("id", runId)
        .retry(false);
      const row = checked.data?.[0];
      if (
        checked.status !== 200 ||
        checked.error ||
        !Array.isArray(checked.data) ||
        checked.data.length !== 1 ||
        row?.id !== runId
      )
        return false;
      if (row.status !== "pending") return row.status === status && row.cost_usd === estimate;
    } catch {
      return false;
    }
  }
  return false;
}

type Admission = { ok: true; id: string } | { ok: false; message: string };

export async function reserveFoundingRun(
  ipHash: string,
  domain: string | null,
): Promise<Admission> {
  // Server-generated before the database call. A bad reply may contain
  // another run's identifier. Never complete or dispatch that identifier.
  const id = crypto.randomUUID();
  try {
    const claim = await supabaseAdmin
      .rpc("claim_founding_run", {
        _attempt_id: id,
        _ip_hash: ipHash,
        _domain: domain,
        _per_ip: FOUNDING_LIMITS.perIpPerDay,
        _per_domain: FOUNDING_LIMITS.perDomainPerDay,
        _per_day: FOUNDING_LIMITS.runsPerDay,
        _cost_ceiling_usd: FOUNDING_LIMITS.costCeilingUsdPerDay,
      })
      .retry(false);
    if (
      claim.status === 200 &&
      !claim.error &&
      Array.isArray(claim.data) &&
      claim.data.length === 1
    ) {
      const row = claim.data[0];
      if (row?.allowed === true && row.reason === "ok" && row.run_id === id)
        return { ok: true, id };
      if (row?.allowed === false && row.run_id === null && typeof row.reason === "string")
        return {
          ok: false,
          message: Object.hasOwn(REFUSALS, row.reason) ? refusalFor(row.reason) : REFUSALS.paused,
        };
    }
  } catch {
    // A lost receipt may still have reserved budget.
  }
  // No worker dispatch, so zero is known. No-op if the claim never reached the database.
  await closeFoundingRun(id, "failed", 0);
  return { ok: false, message: REFUSALS.paused };
}
