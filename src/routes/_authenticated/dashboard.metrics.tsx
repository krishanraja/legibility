import { ReferenceTable } from "@/components/ReferenceTable";
import { createFileRoute } from "@tanstack/react-router";
import { ReadFailure } from "@/components/ReadFailure";
import { useDashboardRead } from "@/hooks/use-dashboard-read";

import { InternalList } from "@/components/admin/InternalList";
import { getMetrics } from "@/lib/api/metrics.functions";

function MetricsPage() {
  const { data: m, loading, reload: load } = useDashboardRead(getMetrics);

  if (loading) return <p role="status">Loading metrics…</p>;
  if (!m)
    return (
      <>
        <h1 className="font-display text-4xl">Metrics</h1>
        <ReadFailure retry={load}>We could not verify access or load these metrics.</ReadFailure>
      </>
    );
  if (!m.admin) {
    return (
      <div>
        <h1 className="font-display text-4xl">Metrics</h1>
        <p className="mt-3 text-muted-foreground">
          This surface is available to Legibility admins only.
        </p>
      </div>
    );
  }

  const ev = m.latestEval;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-4xl">Metrics</h1>
        <p className="mt-2 text-muted-foreground">
          External keys count once per UTC week after their first trusted read. Supporting signals
          use their own reporting windows.
        </p>
      </div>

      {(!m.totals || !m.byMethod || !m.kill || m.evalUnavailable) && (
        <ReadFailure retry={load}>
          Some metrics are unavailable. Missing readings are marked below.
        </ReadFailure>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Tile
          label="North Star: external keys this week"
          value={m.totals ? String(m.totals.keys) : "not measured"}
          sub={
            m.totals
              ? `${m.totals.isoWeek}, ${m.totals.trustedReads} trusted reads, internal excluded`
              : "Weekly key count unavailable"
          }
        />
        <Tile
          label="Billable reads (8wk)"
          value={m.totals ? String(m.totals.billable) : "not measured"}
        />
        <Tile
          label="Test precision at gate"
          value={ev ? String(ev.precision_at_gate) : "not measured"}
          sub={
            ev
              ? `${ev.calibration_version}, ${ev.n} items. ${ev.restored ? "Restored record dated" : "Recorded"} ${new Date(ev.created_at).toISOString().slice(0, 10)} UTC. Wilson lower bound ${ev.precision_wilson_low}.`
              : m.evalUnavailable
                ? "evaluation unavailable"
                : "no eval run"
          }
        />
        <Tile
          label="Active accounts (8wk)"
          value={m.totals ? String(m.totals.accounts) : "not measured"}
        />
      </div>

      <Section title="Gate pass rate by extraction method">
        <p className="mb-3 text-sm text-muted-foreground">
          Calls with a recorded confidence over the past 30 days, including internal calls. The rate
          measures how often a read passed the gate. The test above measures accuracy.
        </p>
        {!m.byMethod ? (
          <Empty>Method data unavailable.</Empty>
        ) : m.byMethod.length === 0 ? (
          <Empty>No calls with recorded confidence this window.</Empty>
        ) : (
          <ReferenceTable
            kind="metrics"
            label="Gate pass rates"
            columns={["method", "calls", "gate pass", "rate"]}
            rows={m.byMethod.map((r) => [
              r.method,
              String(r.calls),
              String(r.gate_pass),
              String(r.gate_pass_rate),
            ])}
          />
        )}
      </Section>

      <Section title="Internal list (left out of the North Star)">
        <InternalList onChange={load} />
      </Section>

      <Section title="Monthly review signals">
        <p className="mb-3 text-sm text-muted-foreground">
          These signals include internal activity. The live trust rate is the share of calls marked
          billable over 28 days. A missing value means there was no measured rate. Review a warning
          when it appears. The eight-week decision requires all three criteria and at least ten
          active accounts.
        </p>
        {!m.kill ? (
          <Empty>Signals unavailable.</Empty>
        ) : (
          <ReferenceTable
            kind="metrics"
            label="Monthly signals"
            columns={["signal", "value", "review guide", "status"]}
            rows={m.kill.map((k) => [
              k.signal === "hard_domain_share" ? "URL input share" : k.signal,
              k.value === null ? "no-data" : String(k.value),
              k.red_threshold,
              k.status,
            ])}
          />
        )}
      </Section>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 rounded-md border border-hairline bg-surface p-5">
      <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className="mt-2 font-display text-3xl">{value}</div>
      {sub && <div className="mt-1 font-mono text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-hairline bg-surface p-6 text-center font-mono text-xs text-muted-foreground">
      {children}
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/dashboard/metrics")({
  component: MetricsPage,
});
