import { createFileRoute, Link } from "@tanstack/react-router";
import { ReadFailure } from "@/components/ReadFailure";
import { useDashboardRead } from "@/hooks/use-dashboard-read";
import { getMyUsage } from "@/lib/api/account.functions";

function UsagePage() {
  const { data, loading, reload } = useDashboardRead(getMyUsage);
  const heading = <h1 className="font-display text-4xl">Usage</h1>;
  if (loading) return <p role="status">Loading usage…</p>;
  if (!data)
    return (
      <>
        {heading}
        <ReadFailure retry={reload}>We could not verify your usage or allowance.</ReadFailure>
      </>
    );

  const { grant, month, extra } = data;
  const trial = grant.plan_id === "trial";
  const cells = [
    ["Trusted reads", grant.used_billable.toLocaleString("en-US")],
    ["Included", grant.included_calls.toLocaleString("en-US")],
    ["Plan", grant.plan_id[0].toUpperCase() + grant.plan_id.slice(1)],
  ];
  return (
    <div>
      {heading}
      <p className="mt-3 text-muted-foreground">
        {trial ? "Since the start of your trial." : "This calendar month, UTC."} Each trusted read
        uses one unit, including a cached result.
      </p>
      <dl className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {cells.map(([k, v]) => (
          <div key={k} className="rounded-md border border-hairline bg-surface p-5">
            <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              {k}
            </dt>
            <dd className="mt-2 font-display text-3xl">{v}</dd>
          </div>
        ))}
      </dl>
      {extra && (
        <p className="mt-5 max-w-2xl">
          {extra.count.toLocaleString("en-US")} additional trusted{" "}
          {extra.count === 1 ? "read" : "reads"} this month.{" "}
          {extra.estimate ? (
            <>
              At your current rate, the estimated overage is <strong>{extra.estimate}</strong>.
            </>
          ) : (
            "We could not verify your current rate."
          )}{" "}
          We’ll contact you before issuing any extra invoice.
        </p>
      )}
      {!grant.allowed && (
        <p role="status" className="mt-5 text-sm">
          {grant.reason === "cost_fuse"
            ? "Your free usage safety limit has been reached."
            : trial
              ? "Your trial and free allowance are used up."
              : "Your included free reads are used up."}{" "}
          <Link to="/dashboard/billing" className="underline">
            View plans
          </Link>
        </p>
      )}
      <h2 className="mt-8 font-display text-2xl">All calls this month</h2>
      <p className="mt-2 text-muted-foreground">
        {month.calls.toLocaleString("en-US")} total, {month.cached_calls.toLocaleString("en-US")}{" "}
        with a recorded cache hit and {month.live_calls.toLocaleString("en-US")} without one.
      </p>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        A comparison counts once and can include both cached and fresh items. These totals include
        failed calls and other calls that used no allowance.
      </p>
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        Legibility’s reported processing cost was ${month.cost_usd.toFixed(6)} USD. Your plan sets
        the price you pay.{" "}
        <Link className="underline" to="/dashboard/billing">
          View billing
        </Link>
      </p>
    </div>
  );
}
export const Route = createFileRoute("/_authenticated/dashboard/usage")({ component: UsagePage });
