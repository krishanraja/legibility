import { createFileRoute } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";
import { PAYMENT_ATTEMPTS_PER_MINUTE } from "@/lib/api/rate-limit";
import {
  NO_SUBSCRIPTION_PER_MINUTE,
  RATE_LIMITS,
  RATE_WINDOW_SECONDS,
} from "@/content/api-reference";

const PRE = "rounded-md border border-hairline bg-surface p-5 font-mono text-sm overflow-x-auto";

export const Route = createFileRoute("/docs/rate-limits")({
  head: () => ({
    meta: pageMeta({
      title: "Rate limits · Legibility docs",
      description:
        "Check your account’s per-minute limit, the separate limit on x402 payment attempts and how long to wait after a 429 response.",
      path: "/docs/rate-limits",
    }),
  }),
  component: () => (
    <article className="space-y-6">
      <h1 className="font-display text-5xl">Rate limits</h1>
      <p className="text-lg text-muted-foreground">
        Keyed calls are limited per account over a sliding {RATE_WINDOW_SECONDS}-second window.
        Recorded calls include cache hits and misses. In-flight calls also reserve room in your
        allowance. A <code>429 allowance_busy</code> can mean that another read is still running. A{" "}
        <code>402</code> can mean you have used your Free allowance or reached a safety limit.
      </p>

      <table className="w-full text-sm border border-hairline rounded-md overflow-hidden">
        <thead className="bg-surface font-mono text-xs uppercase tracking-widest text-muted-foreground text-left">
          <tr>
            <th className="px-4 py-3">Plan</th>
            <th className="px-4 py-3">Calls per minute</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline font-mono text-xs">
          {RATE_LIMITS.map((r) => (
            <tr key={r.planId}>
              <td className="px-4 py-3 text-foreground">{r.plan}</td>
              <td className="px-4 py-3 text-muted-foreground">
                {r.perMinute.toLocaleString("en-GB")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground">
        An account without an active subscription gets {NO_SUBSCRIPTION_PER_MINUTE} calls per
        minute. <span className="font-mono">report_outcome</span> is not rate limited.
      </p>

      <h2 className="font-display text-2xl mt-8">Response headers</h2>
      <p className="text-muted-foreground">
        After the rate check, a successful keyed REST response from{" "}
        <span className="font-mono">read_product</span>,{" "}
        <span className="font-mono">resolve_product</span>,{" "}
        <span className="font-mono">compare_products</span> and{" "}
        <span className="font-mono">brief_product</span> includes these headers.
      </p>
      <pre role="group" aria-label="Rate limit headers" tabIndex={0} className={PRE}>
        {`x-ratelimit-limit:     600
x-ratelimit-remaining: 587
x-ratelimit-reset:     ${RATE_WINDOW_SECONDS}`}
      </pre>
      <p className="text-muted-foreground">
        <span className="font-mono">x-ratelimit-reset</span> gives the window length in seconds.
        Remaining calls reflect the check before the request. Parallel reads can change that number.
      </p>

      <h2 className="font-display text-2xl mt-8">429 response</h2>
      <pre role="group" aria-label="Rate limit error response" tabIndex={0} className={PRE}>
        {`HTTP/1.1 429
retry-after: ${RATE_WINDOW_SECONDS}

{ "error": "rate_limited", "message": "Rate limit exceeded. Try again shortly." }`}
      </pre>
      <p className="text-muted-foreground">
        Wait <span className="font-mono">retry-after</span> seconds before retrying. On MCP, a keyed{" "}
        <span className="font-mono">tools/call</span> over the limit returns HTTP{" "}
        <span className="font-mono">429</span> with JSON-RPC error{" "}
        <span className="font-mono">-32099</span> and the same headers.
      </p>

      <h2 className="font-display text-2xl mt-8">x402 calls</h2>
      <p className="text-muted-foreground">
        When testnet payment is enabled, x402 calls run outside an account&apos;s quota and
        per-minute budget. Each server instance accepts up to {PAYMENT_ATTEMPTS_PER_MINUTE} payment
        attempts per minute from one IP address. An attempt can count towards that limit even if no
        payment is taken. A 429 at this step occurs before payment verification.
      </p>
    </article>
  ),
});
