// A5: one row per x402 payment (supabase/migrations/20261027160000_x402_settlements.sql).
//
// A payment is known by its own id: the EIP-3009 authorization nonce the payer signed, which
// is unique per payment and identical on a retry of the same payment. Its hash is the row key,
// so a retried payment never writes a second row. When a payload carries no nonce, the hash of
// the X-PAYMENT header stands in (a retry resends the same header). Never stored: the header,
// the payload, a wallet address or a transaction hash.
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";

import type { PaymentRequirements } from "@/lib/api/x402.server";

/**
 * The USDC to USD rate the rows record, with its date. USDC is a dollar stablecoin and this
 * is its peg, not a market price; change both together if a market rate is ever used.
 */
export const USDC_USD = { rate: 1, as_of: "2026-10-27" } as const;
const USDC_DECIMALS = 6;

const NONCE = /^0x[0-9a-fA-F]{64}$/;
const ATOMIC = /^\d{1,30}$/;

export type PaymentFacts = { paymentId: string; amountAtomic: string };

function sha256(s: string) {
  return createHash("sha256").update(s).digest("hex");
}

/** The payment's id and amount from its X-PAYMENT header, or null when it is not one. */
export function paymentFacts(xPayment: string, reqs: PaymentRequirements): PaymentFacts | null {
  let payload: { payload?: { authorization?: { nonce?: unknown; value?: unknown } } };
  try {
    payload = JSON.parse(Buffer.from(xPayment, "base64").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  const auth = payload.payload?.authorization;
  const nonce = typeof auth?.nonce === "string" && NONCE.test(auth.nonce) ? auth.nonce : null;
  const value = typeof auth?.value === "string" && ATOMIC.test(auth.value) ? auth.value : null;
  return {
    paymentId: nonce
      ? sha256(`nonce:${reqs.network}:${reqs.asset.toLowerCase()}:${nonce.toLowerCase()}`)
      : sha256(`header:${xPayment.trim()}`),
    amountAtomic: value ?? reqs.maxAmountRequired,
  };
}

/**
 * The ledger's network. Base mainnet only when the payment was asked for on Base mainnet
 * ("base"); testnet stays testnet; anything else is not recorded at all.
 */
export function ledgerNetwork(network: string): "base-sepolia" | "base-mainnet" | null {
  if (network === "base-sepolia") return "base-sepolia";
  if (network === "base") return "base-mainnet";
  return null;
}

export function amountUsd(atomic: string): number {
  return (Number(atomic) / 10 ** USDC_DECIMALS) * USDC_USD.rate;
}

export type SettlementOutcome = { ok: boolean; reason?: string };

/** The ledger write for one payment attempt, or null when there is nothing to record. */
export function settlementRow(
  xPayment: string,
  reqs: PaymentRequirements,
  outcome: SettlementOutcome,
  tool: string,
) {
  const facts = paymentFacts(xPayment, reqs);
  const network = ledgerNetwork(reqs.network);
  if (!facts || !network) return null;
  return {
    _payment_id: facts.paymentId,
    _network: network,
    _status: outcome.ok ? "settled" : "failed",
    _amount_usd: amountUsd(facts.amountAtomic),
    _usd_rate: USDC_USD.rate,
    _rate_as_of: USDC_USD.as_of,
    _tool: /^[a-z_]{1,40}$/.test(tool) ? tool : null,
    _failure_reason: outcome.ok ? null : (outcome.reason ?? "failed").slice(0, 200),
  };
}

const admission = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("reserved"), id: z.uuid() }),
  z.strictObject({ state: z.enum(["pending", "settled"]) }),
]);

/** The external request must come after a confirmed database reservation.
 * Do not repeat either operation on a transport error. */
export async function beginSettlement(xPayment: string, reqs: PaymentRequirements, tool: string) {
  const row = settlementRow(xPayment, reqs, { ok: true }, tool);
  if (!row?._tool) return null;
  const id = randomUUID();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error, status } = await supabaseAdmin.rpc("begin_x402_settlement", {
      _attempt_id: id,
      _payment_id: row._payment_id,
      _network: row._network,
      _amount_usd: row._amount_usd,
      _usd_rate: row._usd_rate,
      _rate_as_of: row._rate_as_of,
      _tool: row._tool,
    });
    const result = admission.safeParse(data);
    if (status !== 200 || error !== null || !result.success) return null;
    if (result.data.state === "reserved" && result.data.id !== id) return null;
    return result.data;
  } catch {
    return null;
  }
}

/** A provider proof is still valid if the local write failed. Its durable
 * reservation then remains visible to the waiting-queue monitor. */
export async function recordSettlement(
  xPayment: string,
  reqs: PaymentRequirements,
  outcome: SettlementOutcome,
  tool: string,
  attemptId: string | null = null,
): Promise<"recorded" | "settled" | "pending" | undefined> {
  const row = settlementRow(xPayment, reqs, outcome, tool);
  if (!row) return;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error, status } = await supabaseAdmin.rpc("record_x402_settlement", {
      ...row,
      _attempt_id: attemptId,
    });
    if (
      status === 200 &&
      error === null &&
      (data === "recorded" || data === "settled" || data === "pending")
    )
      return data;
  } catch {
    // Use the same non-sensitive diagnostic for transport errors.
  }
  console.error("[x402] Local receipt unconfirmed. Check outstanding payments.");
}
