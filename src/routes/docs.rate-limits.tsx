import { createFileRoute } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";
import { HOMEPAGE_CHECKS_PER_MINUTE, PAYMENT_ATTEMPTS_PER_MINUTE } from "@/lib/api/rate-limit";
import {
  NO_SUBSCRIPTION_PER_MINUTE,
  RATE_LIMITS,
  RATE_WINDOW_SECONDS,
} from "@/content/api-reference";

const PRE = "code-block";

export const Route = createFileRoute("/docs/rate-limits")({
  head: () => ({
    meta: pageMeta({
      title: "Rate limits · Legibility docs",
      description:
        "Check your account’s per-minute limit, the limit on free checks and how long to wait after a 429 response.",
      path: "/docs/rate-limits",
    }),
  }),
  component: () => (
    <article className="space-y-6">
      <h1 className="max-w-[16em]">Rate limits</h1>
      <p className="text-lg text-muted-foreground">
        Keyed calls are limited per account over a sliding {RATE_WINDOW_SECONDS}-second window.
        Recorded calls include cache hits and misses. In-flight calls also reserve room in your
        allowance. A <code>429 allowance_busy</code> can mean that another read is still running. A{" "}
        <code>402</code> can mean you have used your Free allowance or reached a safety limit.
      </p>

      <table className="w-full max-w-[38em] border-y-[3px] border-ink text-base">
        <thead className="label-line border-b border-hairline text-left">
          <tr>
            <th className="py-3 pr-4">Plan</th>
            <th className="py-3 pr-4">Calls per minute</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {RATE_LIMITS.map((r) => (
            <tr key={r.planId}>
              <td className="py-3 pr-4">{r.plan}</td>
              <td className="py-3 pr-4 tabular-nums">{r.perMinute.toLocaleString("en-GB")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground">
        An account without an active subscription gets {NO_SUBSCRIPTION_PER_MINUTE} calls per
        minute. <span className="font-mono">report_outcome</span> is not rate limited.
      </p>

      <h2 className="mt-8">Response headers</h2>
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

      <h2 className="mt-8">429 response</h2>
      <pre
        role="group"
        aria-label="Rate limit error response"
        tabIndex={0}
        className={`${PRE} command`}
      >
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

      <h2 className="mt-8">Free checks and parked payments</h2>
      <p className="text-muted-foreground">
        A dispute check needs no key, so it is limited by IP address: up to{" "}
        {HOMEPAGE_CHECKS_PER_MINUTE} a minute on each server instance. Pay per call over x402 is
        parked. If it is ever switched on, each server instance accepts up to{" "}
        {PAYMENT_ATTEMPTS_PER_MINUTE} payment attempts a minute from one IP address.
      </p>
    </article>
  ),
});
