import { createFileRoute } from "@tanstack/react-router";

// The tools, their titles, output schemas and annotations, and the server's name and version
// live in src/lib/api/mcp-tools.ts, which the discovery document and server.json read too.
import {
  PROTOCOL_VERSION as PROTOCOL,
  SERVER_INFO,
  TOOLS,
  toolCallResult,
} from "@/lib/api/mcp-tools";
import { APP_ORIGIN } from "@/config/product";
import { clientIp, createLimiter } from "@/lib/api/rate-limit";
import { TRIAL_USED_UP_MESSAGE } from "@/lib/api/trial";
import { LookupUnavailable, RETRY_AFTER_SECONDS, UNAVAILABLE_MESSAGE } from "@/lib/api/unavailable";
import type { PaymentRequirements } from "@/lib/api/x402.server";

// MCP server (JSON-RPC 2.0 over HTTP POST). Discovery (initialize / tools/list / ping) is free.
// tools/call requires EITHER a valid lgk_ API key (Bearer) OR, when a payee address is
// configured, an x402 payment (X-PAYMENT header, on Base Sepolia via a facilitator). Keyed calls
// are rate-limited and metered. An x402 payment is verified first and taken only when a trusted
// product comes back, so an empty read costs the agent nothing.

// A payment that buys nothing is not taken, so it can be presented again. Without a bound, one
// signature would buy unlimited empty reads. A payment that is taken cannot be reused: the chain
// refuses its nonce.
const paymentCalls = createLimiter(60, 60_000);

function rpc(id: unknown, result: unknown, extraHeaders?: Record<string, string>) {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: id ?? null, result }), {
    headers: { "content-type": "application/json", ...(extraHeaders ?? {}) },
  });
}
function rpcError(id: unknown, code: number, message: string) {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }),
    {
      headers: { "content-type": "application/json" },
    },
  );
}
/** A JSON-RPC error with the HTTP status that carries it. */
function httpError(
  id: unknown,
  status: number,
  code: number,
  message: string,
  extraHeaders?: Record<string, string>,
) {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }),
    { status, headers: { "content-type": "application/json", ...(extraHeaders ?? {}) } },
  );
}
function unavailable(id: unknown) {
  return httpError(id, 503, -32097, UNAVAILABLE_MESSAGE, {
    "retry-after": String(RETRY_AFTER_SECONDS),
  });
}
function toolResult(
  id: unknown,
  text: string,
  isError = false,
  extraHeaders?: Record<string, string>,
) {
  return rpc(id, { content: [{ type: "text", text }], isError }, extraHeaders);
}
function json402(bodyObj: unknown) {
  return new Response(JSON.stringify(bodyObj), {
    status: 402,
    headers: { "content-type": "application/json" },
  });
}

export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: { id?: unknown; method?: string; params?: Record<string, unknown> };
        try {
          body = await request.json();
        } catch {
          return rpcError(null, -32700, "Parse error");
        }
        const { id, method, params } = body ?? {};

        switch (method) {
          case "initialize": {
            // A2: the first client that uses a key. A client that sends its key on initialize
            // names itself here (clientInfo.name). Best-effort and once per key; discovery
            // stays free and never fails on it.
            const authz = request.headers.get("authorization");
            const presented = authz?.startsWith("Bearer ") ? authz.slice(7).trim() : null;
            if (presented) {
              const { mcpClientName } = await import("@/lib/api/attribution");
              const clientInfo = params?.clientInfo as { name?: unknown } | undefined;
              const client = mcpClientName(clientInfo?.name);
              if (client) {
                try {
                  const { validateApiKey, recordKeyClient } =
                    await import("@/integrations/supabase/api-keys.server");
                  const principal = await validateApiKey(presented);
                  if (principal) await recordKeyClient(principal.keyId, client);
                } catch {
                  /* attribution best-effort */
                }
              }
            }
            return rpc(id, {
              protocolVersion: (params?.protocolVersion as string) ?? PROTOCOL,
              capabilities: { tools: {} },
              serverInfo: SERVER_INFO,
            });
          }
          case "notifications/initialized":
          case "initialized":
            return new Response(null, { status: 202 });
          case "ping":
            return rpc(id, {});
          case "tools/list":
            return rpc(id, { tools: TOOLS });
          case "tools/call": {
            const name = params?.name as string | undefined;
            const args = (params?.arguments ?? {}) as Record<string, unknown>;
            if (name !== "read_product" && name !== "resolve_product") {
              return rpcError(id, -32602, `Unknown tool: ${String(name)}`);
            }
            // Validate the request shape (free) before charging.
            const payload: Record<string, unknown> = {};
            if (name === "read_product") {
              const hasUrl = typeof args.url === "string" && (args.url as string).length > 0;
              const hasGtin = typeof args.gtin === "string" && (args.gtin as string).length > 0;
              if (hasUrl === hasGtin) {
                return toolResult(
                  id,
                  JSON.stringify({
                    error: "invalid_request",
                    message: "Provide exactly one of: url, gtin.",
                  }),
                  true,
                );
              }
              if (hasUrl) payload.url = args.url;
              if (hasGtin) payload.gtin = args.gtin;
            } else {
              if (typeof args.name !== "string" || (args.name as string).trim().length < 2) {
                return toolResult(
                  id,
                  JSON.stringify({
                    error: "invalid_request",
                    message: "Provide a product name (2+ chars).",
                  }),
                  true,
                );
              }
              payload.name = (args.name as string).trim();
            }
            if (typeof args.min_confidence === "number")
              payload.min_confidence = args.min_confidence;

            // Auth: a lgk_ key OR, when payments are on, an x402 payment.
            const authz = request.headers.get("authorization");
            const presented = authz?.startsWith("Bearer ") ? authz.slice(7).trim() : null;
            const { validateApiKey } = await import("@/integrations/supabase/api-keys.server");
            let principal: Awaited<ReturnType<typeof validateApiKey>>;
            try {
              principal = await validateApiKey(presented);
            } catch (e) {
              if (e instanceof LookupUnavailable) return unavailable(id);
              throw e;
            }

            const WORKER_URL = process.env.LEGIBILITY_EXTRACTOR_URL;
            const WORKER_TOKEN = process.env.LEGIBILITY_EXTRACTOR_TOKEN;

            let payment: { header: string; reqs: PaymentRequirements } | undefined;
            let xPaymentResponse: string | undefined;
            if (!principal) {
              const { paymentRequirements, quote402, verifyPayment, x402Recipient } =
                await import("@/lib/api/x402.server");
              const payTo = x402Recipient();
              if (!payTo) {
                return httpError(
                  id,
                  401,
                  -32096,
                  `${presented ? "That API key is unknown or revoked." : "An API key is needed."} Send one as "Authorization: Bearer lgk_...". Create a free key at ${APP_ORIGIN}/dashboard/keys. Pay per call is not switched on.`,
                  { "www-authenticate": 'Bearer realm="legibility"' },
                );
              }
              const resource = new URL(request.url).toString();
              const reqs = paymentRequirements(resource, `Legibility ${name}`, payTo);
              const xpay = request.headers.get("x-payment");
              if (!xpay) return json402(quote402(reqs));
              if (paymentCalls.limited(clientIp(request))) {
                return httpError(id, 429, -32099, "Rate limit exceeded.", { "retry-after": "60" });
              }
              const v = await verifyPayment(xpay, reqs);
              if (!v.ok) {
                // A5: every attempt is one ledger row, keyed by the payment's own id.
                const { recordSettlement } = await import("@/lib/api/x402-ledger");
                await recordSettlement(xpay, reqs, v, name);
                return json402(quote402(reqs, { settle_error: v.reason }));
              }
              payment = { header: xpay, reqs };
            }

            // Per-plan rate limit (keyed calls only; x402 calls are paid per call on-chain).
            if (principal) {
              const { rateCheck } = await import("@/integrations/supabase/rate-limit.server");
              const rl = await rateCheck(principal.userId);
              if (!rl.allowed) {
                return new Response(
                  JSON.stringify({
                    jsonrpc: "2.0",
                    id: id ?? null,
                    error: { code: -32099, message: "Rate limit exceeded." },
                  }),
                  {
                    status: 429,
                    headers: {
                      "content-type": "application/json",
                      "retry-after": String(rl.reset),
                      "x-ratelimit-limit": String(rl.limit),
                      "x-ratelimit-remaining": String(Math.max(0, rl.limit - rl.used)),
                      "x-ratelimit-reset": String(rl.reset),
                    },
                  },
                );
              }
              // Monthly quota + cost fuse for keyed calls (x402 calls are paid per call).
              const { entitlementCheck } =
                await import("@/integrations/supabase/entitlement.server");
              let ent: Awaited<ReturnType<typeof entitlementCheck>>;
              try {
                ent = await entitlementCheck(principal.userId);
              } catch (e) {
                if (e instanceof LookupUnavailable) return unavailable(id);
                throw e;
              }
              if (!ent.allowed) {
                return new Response(
                  JSON.stringify({
                    jsonrpc: "2.0",
                    id: id ?? null,
                    error: {
                      code: -32098,
                      message:
                        ent.reason === "trial_used_up"
                          ? TRIAL_USED_UP_MESSAGE
                          : ent.reason === "cost_fuse"
                            ? "Free usage safety limit reached."
                            : `Monthly quota reached (${ent.included_calls} calls). Upgrade to continue.`,
                    },
                  }),
                  { status: 402, headers: { "content-type": "application/json" } },
                );
              }
            }

            if (!WORKER_URL || !WORKER_TOKEN) {
              return toolResult(
                id,
                JSON.stringify({ error: "external_worker_not_configured" }),
                true,
              );
            }
            const started = Date.now();
            let text = JSON.stringify({ error: "upstream_unavailable" });
            let status = 502;
            try {
              const res = await fetch(WORKER_URL, {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  authorization: `Bearer ${WORKER_TOKEN}`,
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(30000),
              });
              text = await res.text();
              status = res.status;
            } catch {
              /* upstream failure */
            }

            const { stampFromResponse } = await import("@/lib/api/meter");
            const stamp = stampFromResponse(
              text,
              payload as { url?: unknown; gtin?: unknown; name?: unknown },
            );
            // A7: a conforming envelope comes back as structuredContent beside its text; an
            // upstream failure or a body that does not match the output schema is an error.
            const result = toolCallResult(text, status);
            if (principal) {
              const { recordUsage } = await import("@/lib/api/usage");
              await recordUsage({
                userId: principal.userId,
                keyId: principal.keyId,
                tool: name,
                endpoint: "/api/mcp",
                status,
                latencyMs: Date.now() - started,
                stamp,
              });
            } else if (payment && !result.isError && stamp.billable) {
              // The same test that makes a keyed read billable. The product is handed over only
              // once the payment has gone through.
              const { quote402, settlePayment } = await import("@/lib/api/x402.server");
              const { recordSettlement } = await import("@/lib/api/x402-ledger");
              const s = await settlePayment(payment.header, payment.reqs);
              await recordSettlement(payment.header, payment.reqs, s, name);
              if (!s.ok) return json402(quote402(payment.reqs, { settle_error: s.reason }));
              xPaymentResponse = s.settleHeader;
            }

            return rpc(
              id,
              result,
              xPaymentResponse ? { "x-payment-response": xPaymentResponse } : undefined,
            );
          }
          default:
            return rpcError(id, -32601, `Method not found: ${String(method)}`);
        }
      },
      GET: async () =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            error: { code: -32000, message: "Method not allowed." },
            id: null,
          }),
          { status: 405, headers: { "content-type": "application/json", allow: "POST" } },
        ),
    },
  },
});
