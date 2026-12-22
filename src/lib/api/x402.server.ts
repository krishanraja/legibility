// x402 (HTTP 402) settlement on Base Sepolia via a facilitator (Coinbase x402 v1 schema).
// Lets an autonomous agent pay per call in USDC instead of holding a lgk_ API key.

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
    error: "Payment required: provide a lgk_ API key (Bearer) or a settled X-PAYMENT header.",
    accepts: [reqs],
    ...(extra ?? {}),
  };
}

export type PaymentAnswer = { ok: boolean; reason?: string };
export type SettleAnswer = PaymentAnswer & { settleHeader?: string };

/** One facilitator call. Null when it could not be reached or did not answer JSON. */
async function facilitator(
  step: "verify" | "settle",
  payment: unknown,
  reqs: PaymentRequirements,
  timeoutMs: number,
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${FACILITATOR}/${step}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ x402Version: 1, paymentPayload: payment, paymentRequirements: reqs }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return await res.json();
  } catch {
    return null;
  }
}

/** The payment inside an X-PAYMENT header, or undefined when the header is not one. */
function decodePayment(xPayment: string): unknown {
  try {
    return JSON.parse(Buffer.from(xPayment, "base64").toString("utf8"));
  } catch {
    return undefined;
  }
}

/** Whether the payment is good. Moves no money. */
export async function verifyPayment(
  xPayment: string,
  reqs: PaymentRequirements,
): Promise<PaymentAnswer> {
  const payment = decodePayment(xPayment);
  if (payment === undefined) return { ok: false, reason: "malformed X-PAYMENT header" };
  const verify = await facilitator("verify", payment, reqs, 15000);
  if (!verify) return { ok: false, reason: "facilitator verify unreachable" };
  if (!verify.isValid) {
    return { ok: false, reason: (verify.invalidReason as string) ?? "payment not valid" };
  }
  return { ok: true };
}

/**
 * Take the payment. Called only after verifyPayment and only once there is a trusted product to
 * hand over, so an empty read costs the agent nothing. Returns the base64 X-PAYMENT-RESPONSE
 * (settlement proof, including the on-chain transaction hash).
 */
export async function settlePayment(
  xPayment: string,
  reqs: PaymentRequirements,
): Promise<SettleAnswer> {
  const settled = await facilitator("settle", decodePayment(xPayment), reqs, 30000);
  if (!settled) return { ok: false, reason: "facilitator settle unreachable" };
  if (!settled.success) {
    return { ok: false, reason: (settled.errorReason as string) ?? "settlement failed" };
  }
  return { ok: true, settleHeader: Buffer.from(JSON.stringify(settled)).toString("base64") };
}
