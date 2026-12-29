import { createFileRoute } from "@tanstack/react-router";

// The tools, their titles, output schemas and annotations, and the server's name and version
// live in src/lib/api/mcp-tools.ts, which the discovery document and server.json read too.
import {
  HANDSHAKE_VERSION,
  PROTOCOL_VERSION,
  SERVER_INFO,
  CHECK_SALE,
  CAN_BUY,
  listedTools,
  toolCallResult,
} from "@/lib/api/mcp-tools";
import {
  cachedList,
  discovery,
  eraOf,
  modernReply,
  removed,
  supportedVersion,
} from "@/lib/api/mcp-modern";
import { isOn } from "@/lib/api/switches";
import { APP_ORIGIN } from "@/config/product";
import { clientIp, createLimiter, PAYMENT_ATTEMPTS_PER_MINUTE } from "@/lib/api/rate-limit";
import { TRIAL_USED_UP_MESSAGE } from "@/lib/api/trial";
import { LookupUnavailable, RETRY_AFTER_SECONDS, UNAVAILABLE_MESSAGE } from "@/lib/api/unavailable";
import type { PaymentRequirements } from "@/lib/api/x402.server";

// MCP server (JSON-RPC 2.0 over HTTP POST). Discovery (server/discover, initialize, tools/list,
// ping) is free. A request in the 28 July 2026 form and one in the older form get the same answer.
// tools/call requires EITHER a valid lgk_ API key (Bearer) OR, when a payee address is
// configured, an x402 payment (X-PAYMENT header, on Base Sepolia via a facilitator). Keyed calls
// are rate-limited and metered. An x402 payment is verified first and taken only when a trusted
// product comes back, so an empty read costs the agent nothing.

// A payment that buys nothing is not taken, so it can be presented again. Without a bound, one
// signature would buy unlimited empty reads. A payment that is taken cannot be reused: the chain
// refuses its nonce.
const paymentCalls = createLimiter(PAYMENT_ATTEMPTS_PER_MINUTE, 60_000);

type RequestId = string | number;

function rpc(id: RequestId, result: unknown, extraHeaders?: Record<string, string>) {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json",
      ...(extraHeaders ?? {}),
    },
  });
}
function rpcError(id: unknown, code: number, message: string) {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }),
    {
      headers: { "cache-control": "no-store", "content-type": "application/json" },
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
  data?: Record<string, unknown>,
) {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code, message, data } }),
    {
      status,
      headers: {
        "cache-control": "no-store",
        "content-type": "application/json",
        ...(extraHeaders ?? {}),
      },
    },
  );
}
function unavailable(id: unknown) {
  return httpError(id, 503, -32097, UNAVAILABLE_MESSAGE, {
    "retry-after": String(RETRY_AFTER_SECONDS),
  });
}
function paymentConflict(id: unknown, state: "settled" | "pending") {
  return httpError(
    id,
    409,
    -32090,
    state === "settled"
      ? "This payment already settled. Do not pay again. Contact support if your product was not delivered."
      : "This payment is pending confirmation. Check its status before another request. Do not pay again.",
  );
}
function paymentUnavailable(id: unknown) {
  return httpError(
    id,
    503,
    -32092,
    "We could not verify your payment record. No settlement was requested on this call.",
  );
}
function toolResult(
  id: RequestId,
  text: string,
  isError = false,
  extraHeaders?: Record<string, string>,
) {
  return rpc(id, { content: [{ type: "text", text }], isError }, extraHeaders);
}
function json402(bodyObj: unknown) {
  return new Response(JSON.stringify(bodyObj), {
    status: 402,
    headers: { "cache-control": "no-store", "content-type": "application/json" },
  });
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Only a correlatable request can consume a read. In particular, an
// id-less tools/call must never enter the payment or usage paths.
// Keep accepting the older shorthand with no jsonrpc member, but reject
// explicit versions other than 2.0 and messages that also claim to be replies.
function parseMessage(body: unknown, headers: Headers) {
  if (!object(body)) return httpError(null, 400, -32600, "Expected one JSON-RPC request.");
  const { method, params } = body;
  const id =
    typeof body.id === "string" || (typeof body.id === "number" && Number.isSafeInteger(body.id))
      ? body.id
      : null;
  if (
    (body.jsonrpc !== undefined && body.jsonrpc !== "2.0") ||
    "result" in body ||
    "error" in body ||
    typeof method !== "string" ||
    !method.trim() ||
    (params !== undefined && !object(params))
  ) {
    return httpError(id, 400, -32600, "Invalid JSON-RPC request.");
  }
  const era = eraOf(headers, method, params);
  if ("refused" in era) {
    const { code, message, data } = era.refused;
    return httpError(id, 400, code, message, undefined, data);
  }
  if (era.modern && removed(method)) return httpError(id, 404, -32601, "Method not found.");
  if (method === "initialized" || method.startsWith("notifications/")) {
    if ("id" in body) return httpError(id, 400, -32600, "Omit the id on notifications.");
    // The server is stateless. Notifications do not dispatch tools.
    return new Response(null, { status: 202, headers: { "cache-control": "no-store" } });
  }
  if (id === null) {
    return httpError(null, 400, -32600, "Use a string or safe integer for the JSON-RPC id.");
  }
  return { id, method, params, ...era };
}

/** The two deal checks, or null while they are closed. */
async function openDeals() {
  if (!isOn("deals")) return null;
  const deals = await import("@/lib/api/deal-route.server");
  return deals.dealsOpen() ? deals : null;
}

type Message = Exclude<ReturnType<typeof parseMessage>, Response>;

/** Answer one checked request. Both eras share every tool, charge and refusal below. */
async function answer(request: Request, message: Message): Promise<Response> {
  const { id, method, params } = message;

  switch (method) {
    case "initialize": {
      const proposed = params?.protocolVersion;
      if (proposed !== undefined && (typeof proposed !== "string" || !proposed.trim())) {
        return rpcError(id, -32602, "Supply the MCP protocol version as a string.");
      }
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
        // A client that opens with a handshake is offered the newest version that has one.
        protocolVersion:
          supportedVersion(proposed) && proposed !== PROTOCOL_VERSION
            ? proposed
            : HANDSHAKE_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      });
    }
    case "server/discover":
      return rpc(id, discovery(!!(await openDeals())));
    case "ping":
      return rpc(id, {});
    case "tools/list":
      return rpc(
        id,
        cachedList(
          listedTools({
            saleAnswer: isOn("saleAnswer"),
            deals: !!(await openDeals()),
            visits: isOn("visits"),
          }),
        ),
      );
    case "tools/call": {
      const name = params?.name;
      const args = params?.arguments;
      if (name === "check_terms" || name === "check_deal") {
        const deals = await openDeals();
        if (deals) {
          const wait = paymentCalls.take(`deal:${clientIp(request)}`);
          if (wait)
            return httpError(id, 429, -32099, "Rate limit exceeded.", {
              "retry-after": String(wait.seconds),
            });
          try {
            const { status, body } = await deals.answerDeal(name, args, request);
            const said = JSON.stringify(body);
            return status === 200
              ? rpc(id, { content: [{ type: "text", text: said }], structuredContent: body })
              : toolResult(id, said, true);
          } catch (e) {
            if (e instanceof LookupUnavailable) return unavailable(id);
            throw e;
          }
        }
      }
      if (name === CHECK_SALE.name && isOn("saleAnswer")) {
        const { answerSale } = await import("@/lib/api/sale-check.server");
        const wait = paymentCalls.take(`sale:${clientIp(request)}`);
        if (wait)
          return httpError(id, 429, -32099, "Rate limit exceeded.", {
            "retry-after": String(wait.seconds),
          });
        try {
          const sale = await answerSale(args, "mcp", request);
          return toolResult(id, JSON.stringify(sale.body), sale.status !== 200);
        } catch (e) {
          if (e instanceof LookupUnavailable) return unavailable(id);
          throw e;
        }
      }
      if (name === CAN_BUY.name && isOn("visits")) {
        const { answerCanBuy } = await import("@/lib/api/shop-visit.server");
        const wait = paymentCalls.take(`visit:${clientIp(request)}`);
        if (wait)
          return httpError(id, 429, -32099, "Rate limit exceeded.", {
            "retry-after": String(wait.seconds),
          });
        try {
          const visit = await answerCanBuy(args);
          return toolResult(id, JSON.stringify(visit.body), visit.status !== 200);
        } catch (e) {
          if (e instanceof LookupUnavailable) return unavailable(id);
          throw e;
        }
      }
      if (name === "dispute_check") {
        const { handleDisputeCheck } = await import("@/lib/api/dispute-check.server");
        const url = args && typeof args === "object" && "url" in args ? args.url : undefined;
        const response = await handleDisputeCheck(
          new Request(request.url, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-forwarded-for": request.headers.get("x-forwarded-for") ?? "",
            },
            body: JSON.stringify({ url }),
          }),
        );
        const said = await response.text();
        return toolResult(id, said, response.status !== 200);
      }
      if (name === "get_evidence") {
        const { readEvidencePack } = await import("@/lib/api/evidence-tools.server");
        const evidenceId = args && typeof args === "object" && "id" in args ? args.id : undefined;
        try {
          const got = await readEvidencePack(evidenceId);
          return toolResult(id, JSON.stringify(got.body), got.status !== 200);
        } catch (e) {
          if (e instanceof LookupUnavailable) return unavailable(id);
          throw e;
        }
      }
      if (name !== "read_product" && name !== "resolve_product") {
        return rpcError(id, -32602, "Unknown tool. Use tools/list to see available tools.");
      }
      // Validate the request shape (free) before charging.
      const { selector, selectorError, readProduct, readError, workerConfig } =
        await import("@/lib/api/product-read.server");
      const payload = selector(name, args);
      if (!payload)
        return toolResult(
          id,
          JSON.stringify({
            error: "invalid_request",
            message:
              name === "read_product"
                ? selectorError(
                    args,
                    "Provide exactly one public product URL or valid GTIN. Check any confidence threshold.",
                  )
                : "Provide a product name of at least two characters. Check any confidence threshold.",
          }),
          true,
        );

      // Auth: a lgk_ key OR, when payments are on, an x402 payment.
      const authz = request.headers.get("authorization");
      const presented = authz?.startsWith("Bearer ") ? authz.slice(7).trim() : null;
      const { validateApiKey } = await import("@/integrations/supabase/api-keys.server");
      let principal: Awaited<ReturnType<typeof validateApiKey>>;
      try {
        const { mcpClientName } = await import("@/lib/api/attribution");
        principal = await validateApiKey(presented, { client: mcpClientName(message.client) });
      } catch (e) {
        if (e instanceof LookupUnavailable) return unavailable(id);
        throw e;
      }

      const config = workerConfig();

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
        const target = new URL(request.url);
        const resource = target.origin + target.pathname;
        const reqs = paymentRequirements(resource, `Legibility ${name}`, payTo);
        const xpay = request.headers.get("x-payment");
        if (!xpay) return json402(quote402(reqs));
        const wait = paymentCalls.take(clientIp(request));
        if (wait) {
          const retry = { "retry-after": String(wait.seconds) };
          if (wait.reason === "busy")
            return httpError(
              id,
              503,
              -32092,
              "Payment verification is unavailable. No settlement was requested.",
              retry,
            );
          return httpError(id, 429, -32099, "Rate limit exceeded.", retry);
        }
        const v = await verifyPayment(xpay, reqs);
        if (v.unavailable)
          return httpError(
            id,
            503,
            -32092,
            "Payment verification is unavailable. No settlement was requested.",
          );
        if (!v.ok) {
          // A declined verification can also be a replay of a payment
          // already in progress. Never offer to charge it again.
          if (!v.malformed) {
            const { recordSettlement } = await import("@/lib/api/x402-ledger");
            const state = await recordSettlement(xpay, reqs, v, name);
            if (!state) return paymentUnavailable(id);
            if (state !== "recorded") return paymentConflict(id, state);
          }
          return json402(quote402(reqs, { settle_error: v.reason }));
        }
        payment = { header: xpay, reqs };
      }

      let blocked: Response | null = null;
      const retryKey = request.headers.get("idempotency-key");
      // Per-plan rate limit (keyed calls only; x402 calls are paid per call on-chain).
      if (principal) {
        const { rateCheck } = await import("@/integrations/supabase/rate-limit.server");
        let rl: Awaited<ReturnType<typeof rateCheck>>;
        try {
          rl = await rateCheck(principal.userId);
        } catch (e) {
          if (e instanceof LookupUnavailable) return unavailable(id);
          throw e;
        }
        if (!rl.allowed) {
          blocked = httpError(id, 429, -32099, "Rate limit exceeded.", {
            "retry-after": String(rl.reset),
            "x-ratelimit-limit": String(rl.limit),
            "x-ratelimit-remaining": String(Math.max(0, rl.limit - rl.used)),
            "x-ratelimit-reset": String(rl.reset),
          });
        } else {
          // Monthly quota + cost fuse for keyed calls (x402 calls are paid per call).
          const { entitlementCheck } = await import("@/integrations/supabase/entitlement.server");
          let ent: Awaited<ReturnType<typeof entitlementCheck>>;
          try {
            ent = await entitlementCheck(principal.userId);
          } catch (e) {
            if (e instanceof LookupUnavailable) return unavailable(id);
            throw e;
          }
          if (!ent.allowed) {
            blocked = httpError(
              id,
              402,
              -32098,
              ent.reason === "trial_used_up"
                ? TRIAL_USED_UP_MESSAGE
                : ent.reason === "cost_fuse"
                  ? "Free usage safety limit reached."
                  : `Monthly quota reached (${ent.included_calls} calls). Upgrade to continue.`,
            );
          }
        }
        if (blocked && retryKey === null) return blocked;
      }

      if (!config) {
        return toolResult(id, JSON.stringify({ error: "external_worker_not_configured" }), true);
      }
      const { reserveRead, UNCERTAIN_USAGE } = await import("@/lib/api/read-receipt");
      let deliveryId: string | undefined;
      if (principal) {
        try {
          const result = await reserveRead(
            principal,
            "/api/mcp/" + name,
            payload,
            retryKey,
            1,
            !!blocked,
          );
          if (blocked && !result.ok && result.status === 429) return blocked;
          if (!result.ok)
            return new Response(
              JSON.stringify({
                jsonrpc: "2.0",
                id,
                error: {
                  code: -32095,
                  message: result.body.message,
                  data: result.body,
                },
              }),
              {
                status: result.status,
                headers: {
                  "cache-control": "no-store",
                  "content-type": "application/json",
                  ...(result.retry ? { "retry-after": result.retry } : {}),
                },
              },
            );
          deliveryId = result.deliveryId;
        } catch (e) {
          if (e instanceof LookupUnavailable) return unavailable(id);
          throw e;
        }
      }
      const started = Date.now();
      const read = await readProduct(config, payload);
      const { status, stamp } = read;
      const text = JSON.stringify(
        read.envelope ? read.envelope : readError(read.error, !!payload.name),
      );
      // A7: a conforming envelope comes back as structuredContent beside its text; an
      // upstream failure or a body that does not match the output schema is an error.
      const result = toolCallResult(text, status);
      // Treat a last-stage schema mismatch as a failed delivery even
      // if the worker passed validation. Keep the cost, clear the
      // trusted stamp via usageRow and withhold the text fallback too.
      const rejected = status === 200 && result.isError;
      if (principal && deliveryId) {
        const { recordUsage } = await import("@/lib/api/usage");
        const confirmed = await recordUsage({
          deliveryId,
          userId: principal.userId,
          keyId: principal.keyId,
          tool: name,
          endpoint: "/api/mcp",
          status: rejected ? 502 : status,
          latencyMs: Date.now() - started,
          stamp,
        });
        if (!confirmed) return httpError(id, 503, -32094, UNCERTAIN_USAGE.message);
      } else if (payment && !result.isError && stamp.billable) {
        // The same test that makes a keyed read billable. The product is handed over only
        // once the payment has gone through.
        const { quote402, settlePayment } = await import("@/lib/api/x402.server");
        const { beginSettlement, recordSettlement } = await import("@/lib/api/x402-ledger");
        const attempt = await beginSettlement(payment.header, payment.reqs, name);
        if (!attempt) return paymentUnavailable(id);
        if (attempt.state !== "reserved") return paymentConflict(id, attempt.state);
        const s = await settlePayment(payment.header, payment.reqs);
        if (s.uncertain)
          return httpError(
            id,
            503,
            -32091,
            "We could not confirm settlement. Do not pay again. Check your payment history and contact support.",
          );
        const state = await recordSettlement(payment.header, payment.reqs, s, name, attempt.id);
        if (!s.ok) {
          if (state !== "recorded") return paymentConflict(id, state ?? "pending");
          return json402(quote402(payment.reqs, { settle_error: s.reason }));
        }
        xPaymentResponse = s.settleHeader;
      }

      if (rejected)
        return toolResult(
          id,
          JSON.stringify(readError("invalid_worker_result", !!payload.name)),
          true,
        );
      const { sealRead } = await import("@/lib/api/seal.server");
      const receipt = read.envelope && (await sealRead(read.envelope, principal?.userId ?? null));
      return rpc(
        id,
        receipt ? toolCallResult(JSON.stringify({ ...read.envelope, receipt }), status) : result,
        xPaymentResponse ? { "x-payment-response": xPaymentResponse } : undefined,
      );
    }
    default:
      return rpcError(id, -32601, "Method not found.");
  }
}

export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try {
          const { boundedText, requestJson } = await import("@/lib/api/bounded-json");
          const deals = await openDeals();
          body = deals
            ? JSON.parse(await boundedText(request, deals.LARGEST_DEAL))
            : await requestJson(request);
        } catch {
          return rpcError(null, -32700, "Parse error");
        }
        const message = parseMessage(body, request.headers);
        if (message instanceof Response) return message;
        const reply = await answer(request, message);
        return message.modern ? modernReply(reply) : reply;
      },
      GET: async () =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            error: { code: -32000, message: "Method not allowed." },
            id: null,
          }),
          {
            status: 405,
            headers: {
              "cache-control": "no-store",
              "content-type": "application/json",
              allow: "POST",
            },
          },
        ),
    },
  },
});
