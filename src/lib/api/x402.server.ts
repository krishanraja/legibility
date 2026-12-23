// x402 (HTTP 402) settlement on Base Sepolia via a facilitator (Coinbase x402 v1 schema).
// Lets an autonomous agent pay per call in USDC instead of holding a lgk_ API key.

import { z } from "zod";
import { boundedText } from "./bounded-json";

const FACILITATOR = process.env.X402_FACILITATOR ?? "https://x402.org/facilitator";
const NETWORK = process.env.X402_NETWORK ?? "base-sepolia";
// USDC on Base Sepolia (6 decimals).
const ASSET = process.env.X402_ASSET ?? "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const PRICE = process.env.X402_PRICE_ATOMIC ?? "10000"; // 0.01 USDC

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const ZERO_ADDRESS = /^0x0{40}$/;

/**
 * The address payments go to, or null when payments are off. Off is the honest state until a
 * real address is configured: a quote that names the zero address asks an agent to burn money.
 */
export function x402Recipient(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const v = env.X402_RECIPIENT?.trim() ?? "";
  return ADDRESS.test(v) && !ZERO_ADDRESS.test(v) ? v : null;
}

export type PaymentRequirements = {
  scheme: "exact";
  network: string;
  maxAmountRequired: string;
  resource: string;
  description: string;
  mimeType: string;
  payTo: string;
  maxTimeoutSeconds: number;
  asset: string;
  extra: { name: string; version: string };
};

export function paymentRequirements(
  resource: string,
  description: string,
  payTo: string,
): PaymentRequirements {
  return {
    scheme: "exact",
    network: NETWORK,
    maxAmountRequired: PRICE,
    resource,
    description,
    mimeType: "application/json",
    payTo,
    maxTimeoutSeconds: 120,
    asset: ASSET,
    extra: { name: "USDC", version: "2" },
  };
}

// The HTTP 402 body an x402 client reads to discover how to pay.
export function quote402(reqs: PaymentRequirements, extra?: Record<string, unknown>) {
  return {
    x402Version: 1,
    error: "Payment required: provide a lgk_ API key (Bearer) or a signed X-PAYMENT header.",
    accepts: [reqs],
    ...(extra ?? {}),
  };
}

export type PaymentAnswer = { ok: boolean; reason?: string; unavailable?: true; malformed?: true };
export type SettleAnswer = {
  ok: boolean;
  reason?: string;
  settleHeader?: string;
  uncertain?: true;
};

// Version 1, exact EVM. Reject payment instructions that do not describe
// our own quote before passing any opaque authorisation to a facilitator.
// Only the facilitator verifies the authorisation and its validity window.
const address = z
  .string()
  .regex(ADDRESS)
  .refine((v) => !ZERO_ADDRESS.test(v));
const payload = z.strictObject({
  x402Version: z.literal(1),
  scheme: z.literal("exact"),
  network: z.string(),
  payload: z.strictObject({
    signature: z.string().min(1),
    authorization: z.strictObject({
      from: address,
      to: address,
      value: z.string().regex(/^[1-9]\d{0,13}$/),
      validAfter: z.string().regex(/^\d{1,20}$/),
      validBefore: z.string().regex(/^\d{1,20}$/),
      nonce: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
    }),
  }),
});

function decodePayment(header: string, reqs: PaymentRequirements) {
  if (header.length > 8192 || !z.base64().safeParse(header).success) return null;
  try {
    const payment = payload.parse(
      JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(Buffer.from(header, "base64"))),
    );
    const auth = payment.payload.authorization;
    return payment.network === reqs.network &&
      auth.to.toLowerCase() === reqs.payTo.toLowerCase() &&
      auth.value === reqs.maxAmountRequired
      ? payment
      : null;
  } catch {
    return null;
  }
}

// A facilitator can send arbitrary text including a wallet, an entire
// authorisation, or credentials. Only known codes may reach a client or log.
const reasons = new Set([
  "insufficient_funds",
  "insufficient_balance",
  "invalid_network",
  "invalid_payload",
  "invalid_payment_requirements",
  "invalid_scheme",
  "unsupported_scheme",
  "invalid_x402_version",
  "invalid_transaction_state",
  "tx_reverted",
  "invalid_exact_evm_payload_authorization_valid_after",
  "invalid_exact_evm_payload_authorization_valid_before",
  "invalid_exact_evm_payload_authorization_value",
  "invalid_exact_evm_payload_signature",
  "invalid_exact_evm_payload_recipient_mismatch",
]);
function publicReason(code: unknown, fallback: string) {
  return typeof code === "string" && reasons.has(code) ? code : fallback;
}

async function facilitator(
  step: "verify" | "settle",
  payment: z.infer<typeof payload>,
  reqs: PaymentRequirements,
  timeoutMs: number,
): Promise<unknown> {
  try {
    const res = await fetch(`${FACILITATOR}/${step}`, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ x402Version: 1, paymentPayload: payment, paymentRequirements: reqs }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    return JSON.parse(await boundedText(res, 16384));
  } catch {
    return null;
  }
}

const verification = z.object({
  isValid: z.boolean(),
  payer: z.string().optional(),
  invalidReason: z.unknown().optional(),
});
const settlement = z.object({
  success: z.boolean(),
  payer: address,
  network: z.string(),
  transaction: z.string(),
  errorReason: z.unknown().optional(),
});

/** Verification alone never authorises product delivery. */
export async function verifyPayment(
  xPayment: string,
  reqs: PaymentRequirements,
): Promise<PaymentAnswer> {
  const payment = decodePayment(xPayment, reqs);
  if (!payment) return { ok: false, malformed: true, reason: "malformed X-PAYMENT header" };
  const verify = verification.safeParse(await facilitator("verify", payment, reqs, 15000));
  if (!verify.success)
    return { ok: false, unavailable: true, reason: "facilitator verify unreachable" };
  const answer = verify.data;
  if (!answer.isValid)
    return { ok: false, reason: publicReason(answer.invalidReason, "payment not valid") };
  if (
    answer.invalidReason != null ||
    answer.payer?.toLowerCase() !== payment.payload.authorization.from.toLowerCase()
  )
    return { ok: false, unavailable: true, reason: "unconfirmed payer" };
  return { ok: true };
}

/** No automatic retry after dispatch. An unreadable response may mean the
 * transfer completed but the acknowledgement was lost. */
export async function settlePayment(
  xPayment: string,
  reqs: PaymentRequirements,
): Promise<SettleAnswer> {
  const payment = decodePayment(xPayment, reqs);
  if (!payment) return { ok: false, reason: "malformed X-PAYMENT header" };
  const settled = settlement.safeParse(await facilitator("settle", payment, reqs, 30000));
  if (!settled.success)
    return { ok: false, uncertain: true, reason: "facilitator settle unreachable" };
  const { success, payer, network, transaction, errorReason } = settled.data;
  if (
    payer.toLowerCase() !== payment.payload.authorization.from.toLowerCase() ||
    network !== reqs.network ||
    (success ? !/^0x[0-9a-fA-F]{64}$/.test(transaction) || errorReason != null : transaction !== "")
  )
    return { ok: false, uncertain: true, reason: "unconfirmed settlement" };
  if (!success) return { ok: false, reason: publicReason(errorReason, "settlement failed") };
  return {
    ok: true,
    settleHeader: Buffer.from(JSON.stringify({ success, payer, network, transaction })).toString(
      "base64",
    ),
  };
}
