import { createFileRoute } from "@tanstack/react-router";
import { getOnly } from "@/lib/api/http";

// Liveness and configuration only. A public probe cannot establish worker
// authentication, offer accuracy, payment eligibility or settlement.

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      ...getOnly,
      GET: async () => {
        const checks: Record<string, string> = {};

        const { workerConfig, pricedReadsHeld } = await import("@/lib/api/product-read.server");
        const { boundedText } = await import("@/lib/api/bounded-json");
        const config = workerConfig();
        let workerOk = false;
        if (config) {
          try {
            const res = await fetch(new URL("/health", config.url), {
              redirect: "error",
              signal: AbortSignal.timeout(8000),
            });
            if (
              res.status === 200 &&
              res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ===
                "application/json"
            ) {
              const probe = JSON.parse(await boundedText(res, 4096));
              workerOk =
                probe?.ok === true &&
                probe.service === "legibility-worker" &&
                typeof probe.version === "string" &&
                probe.version.trim().length > 0;
            } else {
              await res.body?.cancel();
            }
          } catch {
            // Stay degraded on a broken endpoint or response.
          }
        }
        checks.worker = workerOk ? "ok" : "down";
        checks.billing = process.env.STRIPE_SECRET_KEY ? "configured" : "off";
        const { x402Recipient } = await import("@/lib/api/x402.server");
        checks.x402 = x402Recipient() ? "configured" : "off";

        const held = pricedReadsHeld();
        if (held) checks.priced_results = "held";
        const ok = workerOk && !held;
        return new Response(
          JSON.stringify({ status: ok ? "ok" : "degraded", checks, ts: new Date().toISOString() }),
          {
            status: ok ? 200 : 503,
            headers: { "content-type": "application/json", "cache-control": "no-store" },
          },
        );
      },
    },
  },
});
