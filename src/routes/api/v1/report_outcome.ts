import { createFileRoute } from "@tanstack/react-router";
import { postOnly } from "@/lib/api/http";
import { orUnavailable } from "@/lib/api/unavailable";

import { z } from "zod";
import { requestJson } from "@/lib/api/bounded-json";
import { amount, currency } from "@/lib/api/worker-result";

// A report describes what happened after a particular answer. A client can
// retry the same observation but cannot silently rewrite another report.

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

const observation = z
  .object({
    outcome: z.enum([
      "purchased",
      "price_matched",
      "price_mismatch",
      "out_of_stock",
      "wrong_product",
      "other",
    ]),
    request_id: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/)
      .nullish(),
    legibility_id: z
      .string()
      .regex(/^(lg|pl)_[A-Za-z0-9_-]{1,96}$/)
      .nullish(),
    observed_price: amount.nullish(),
    observed_currency: currency.nullish(),
    note: z
      .string()
      .refine((s) => !/(?:@|https?:\/\/|lgk_|\p{Cc})/iu.test(s))
      .transform((s) => Array.from(s).slice(0, 500).join(""))
      .nullish(),
  })
  .refine(
    (x) =>
      !!(x.request_id || x.legibility_id) &&
      (x.observed_price == null) === (x.observed_currency == null),
  );
function unconfirmed() {
  return json(
    {
      error: "outcome_unconfirmed",
      message: "We could not confirm the report. Retry with the same details.",
    },
    503,
  );
}

export const Route = createFileRoute("/api/v1/report_outcome")({
  server: {
    handlers: {
      ...postOnly,
      POST: orUnavailable(async ({ request }) => {
        const authz = request.headers.get("authorization");
        const presented = authz?.startsWith("Bearer ") ? authz.slice(7).trim() : null;
        const { validateApiKey } = await import("@/integrations/supabase/api-keys.server");
        const { firstProductToken } = await import("@/lib/api/attribution");
        const principal = await validateApiKey(presented, {
          client: firstProductToken(request.headers.get("user-agent")),
        });
        if (!principal)
          return json(
            { error: "unauthorized", message: "Provide a valid lgk_ API key as a Bearer token." },
            401,
          );

        let body: unknown;
        try {
          body = await requestJson(request);
        } catch {
          return json({ error: "invalid_json" }, 400);
        }
        const parsed = observation.safeParse(body);
        if (!parsed.success)
          return json(
            {
              error: "invalid_request",
              message:
                "Include an outcome and the request_id or legibility_id. Supply price and currency together. Leave personal details, keys and links out of notes.",
            },
            422,
          );
        const b = parsed.data;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error, status, data } = await supabaseAdmin.rpc("record_read_outcome", {
            _user_id: principal.userId,
            _key_id: principal.keyId,
            _request_id: b.request_id ?? null,
            _legibility_id: b.legibility_id ?? null,
            _outcome: b.outcome,
            _observed_price: b.observed_price ?? null,
            _observed_currency: b.observed_currency ?? null,
            _note: b.note ?? null,
          });
          if (error || status !== 200) return unconfirmed();
          switch (data) {
            case "received":
              return json({ received: true }, 202);
            case "revoked":
              return json({ error: "unauthorized", message: "This key is no longer active." }, 401);
            case "unmatched":
              return json(
                {
                  error: "unmatched_read",
                  message:
                    "Use the request_id of one trusted read from this account. For a comparison, use that item's request_id.",
                },
                422,
              );
            case "conflict":
              return json(
                {
                  error: "outcome_conflict",
                  message: "A different report is already on file for this read.",
                },
                409,
              );
            case "invalid":
              return json(
                { error: "invalid_request", message: "Check the price, currency and note." },
                422,
              );
            default:
              return unconfirmed();
          }
        } catch {
          return unconfirmed();
        }
      }),
    },
  },
});
