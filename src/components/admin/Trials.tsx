import { useRef, useState } from "react";

import { ReadFailure } from "@/components/ReadFailure";
import { useDashboardPage } from "@/hooks/use-dashboard-read";
import { parseGrantForm, trialFuseCents, TRIAL_DEFAULTS } from "@/lib/api/trial";
import type { TrialRow } from "@/lib/api/trial-report";
import { endTrial, getTrials, grantTrial } from "@/lib/api/trials.functions";
import { ConfirmAction } from "./ConfirmAction";
import { adminButton, adminField, PageControls } from "./PageControls";

// A8. Only a deliberate grant by the operator provisions a manual trial.
const states: Record<TrialRow["state"], string> = {
  active: "Active",
  ended: "Ended early",
  expired: "Expired",
  scheduled: "Scheduled",
  paid: "Paid plan in use",
  allowance: "Allowance used",
  cost: "Cost limit reached",
};
const utc = (value: string) => new Date(value).toISOString().slice(0, 16).replace("T", " ");
const empty = { identifier: "", allowance: "", days: "", invitationId: "", costFuseCents: "" };
type Notice = { ok: boolean; text: string };

export function Trials() {
  const { data: payload, loading, reload, showPage } = useDashboardPage(getTrials);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [ending, setEnding] = useState<string | null>(null);
  const focusPage = useRef(false);
  const result = useRef<HTMLParagraphElement | null>(null);

  if (loading) return <p role="status">Loading trial records…</p>;
  if (!payload)
    return <ReadFailure retry={reload}>We could not load the trial records.</ReadFailure>;
  if (!payload.admin) return <p role="alert">This list is available to admins only.</p>;
  const m = payload.measurement;
  const allowance = Number(form.allowance.trim() || TRIAL_DEFAULTS.allowance);
  const estimated = trialFuseCents(
    Number.isInteger(allowance) && allowance > 0 && allowance <= 1_000_000
      ? allowance
      : TRIAL_DEFAULTS.allowance,
    m,
  );
  const lock = busy || !!ending;
  const input = (key: keyof typeof form) => ({
    value: form[key],
    readOnly: lock,
    className: adminField,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setForm({ ...form, [key]: event.target.value });
      setNotice(null);
    },
  });

  async function decide(trial?: TrialRow) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const parsed = parseGrantForm({
        allowance: form.allowance.trim() || undefined,
        days: form.days.trim() || undefined,
        invitationId: form.invitationId,
        costFuseCents: form.costFuseCents.trim(),
      });
      if (!trial && !parsed.ok) {
        setNotice({ ok: false, text: parsed.message });
        return;
      }
      const response = trial
        ? await endTrial({ data: { accountId: trial.account_id } })
        : await grantTrial({
            data: {
              identifier: form.identifier.trim(),
              allowance,
              days: Number(form.days.trim() || TRIAL_DEFAULTS.days),
              invitationId: form.invitationId.trim() || undefined,
              costFuseCents: form.costFuseCents.trim() ? Number(form.costFuseCents) : undefined,
              estimatedFuseCents: estimated,
            },
          });
      if (response.ok) {
        setNotice({
          ok: true,
          text: trial ? `Trial ended for ${trial.label ?? trial.account_id}.` : "Trial granted.",
        });
        if (!trial) setForm(empty);
      } else {
        setNotice({ ok: false, text: response.message });
      }
    } catch {
      setNotice({
        ok: false,
        text: "We could not confirm the change. Check the trial list before trying again.",
      });
    } finally {
      setEnding(null);
      if (trial) await reload();
      else await showPage(0);
      setBusy(false);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) result.current?.focus();
      });
    }
  }
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Each account gets one trial. It starts immediately and stops at the first limit reached. Any
        remaining Free reads stay available. A paid plan takes priority. Granting a trial never
        charges the account.
      </p>
      <form
        className="grid grid-cols-2 items-end gap-3 text-sm sm:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!lock) void decide();
        }}
      >
        <label className="col-span-2">
          Account ID or sign-in address
          <input
            {...input("identifier")}
            required
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            maxLength={320}
          />
        </label>
        <label>
          Allowance
          <input
            {...input("allowance")}
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder={`${TRIAL_DEFAULTS.allowance} reads`}
          />
        </label>
        <label>
          Days
          <input
            {...input("days")}
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder={String(TRIAL_DEFAULTS.days)}
          />
        </label>
        <label className="col-span-2">
          Invitation ID (optional)
          <input
            {...input("invitationId")}
            maxLength={120}
            autoCapitalize="off"
            spellCheck={false}
          />
        </label>
        <label className="col-span-2">
          Cost fuse in cents
          <input
            {...input("costFuseCents")}
            aria-describedby="trial-limit"
            inputMode="decimal"
            pattern="[0-9]*[.]?[0-9]{0,2}"
            placeholder={String(estimated)}
          />
        </label>
        <p id="trial-limit" className="col-span-full text-sm text-muted-foreground">
          Leave the cost fuse blank for a limit of {estimated.toLocaleString("en-US")} cents.{" "}
          {m.calls
            ? `Over the past 30 days, ${m.calls.toLocaleString("en-US")} calls averaged $${m.avg_usd} each. The 95th percentile was $${m.p95_usd}.`
            : "No calls measured in the past 30 days. The estimate uses $0.02 per call."}
        </p>
        <button
          type="submit"
          className={`${adminButton} col-span-full justify-self-start`}
          disabled={lock || !form.identifier.trim()}
        >
          {busy && !ending ? "Granting…" : "Grant trial"}
        </button>
      </form>
      {notice && (
        <p
          ref={result}
          role={notice.ok ? "status" : "alert"}
          tabIndex={-1}
          className={`text-sm [overflow-wrap:anywhere] ${notice.ok ? "" : "text-destructive"}`}
        >
          {notice.text}
        </p>
      )}

      <PageControls
        name="trials"
        page={payload}
        disabled={lock}
        focusOnLoad={focusPage}
        onChange={(page) => {
          setNotice(null);
          focusPage.current = true;
          void showPage(page);
        }}
      />
      {!payload.count ? (
        <p className="rounded-md border border-dashed border-hairline bg-surface p-6 text-center font-mono text-xs text-muted-foreground">
          No trials granted yet.
        </p>
      ) : (
        <ul className="divide-y divide-hairline border-y border-hairline">
          {payload.trials.map((t) => {
            const name = t.label ?? t.account_id;
            const selected = ending === t.account_id;
            return (
              <li
                data-trial
                key={t.account_id}
                className="flex flex-wrap items-center justify-between gap-3 py-4 [overflow-wrap:anywhere]"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <span className="font-mono text-sm">{name}</span>
                    <span
                      className={`text-sm ${t.state === "active" ? "text-signal" : "text-muted-foreground"}`}
                    >
                      {states[t.state]}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">
                    {t.used} of {t.allowance} reads · {t.cost_cents} of {t.cost_fuse_cents} cents
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {utc(t.starts_at)} to {utc(t.ended_at ?? t.ends_at)} UTC
                    {t.invitation_id ? ` · ${t.invitation_id}` : ""}
                  </p>
                </div>
                {t.state !== "ended" && t.state !== "expired" && t.state !== "scheduled" && (
                  <ConfirmAction
                    label="End trial"
                    target={"for " + name}
                    confirm="Confirm end"
                    busy={busy}
                    disabled={!!ending && !selected}
                    open={selected}
                    toggle={(open) => {
                      setNotice(null);
                      setEnding(open ? t.account_id : null);
                    }}
                    onConfirm={() => void decide(t)}
                  >
                    End this trial for {name}? This account cannot start another trial.
                  </ConfirmAction>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
