import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { ReadFailure } from "@/components/ReadFailure";
import { Trials } from "@/components/admin/Trials";
import { adminButton, PageControls } from "@/components/admin/PageControls";
import { useDashboardPage } from "@/hooks/use-dashboard-read";
import { usedTagCount, verdictLabel } from "@/lib/api/cohort";
import { REASON_COPY } from "@/lib/api/readability";
import { getWaitlist, setWaitlistStatus } from "@/lib/api/waitlist.functions";
import type { WaitlistRow, WaitlistStatus } from "@/lib/api/waitlist-report";

const actions = { approved: "Approve", rejected: "Reject", pending: "Move to pending" };
const utc = (value: string) =>
  new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC";

function WaitlistPage() {
  const { data, loading, reload, showPage } = useDashboardPage(getWaitlist);
  const [tab, setTab] = useState<"waitlist" | "trials">("waitlist");
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const focusPage = useRef(false);
  const message = useRef<HTMLParagraphElement>(null);

  const decide = async (row: WaitlistRow, status: WaitlistStatus) => {
    if (saving) return;
    setSaving(row.id);
    setNotice(null);
    try {
      const result = await setWaitlistStatus({
        data: {
          id: row.id,
          status,
          expected: row.status,
          checkId: row.check_id,
          approvedAt: row.approved_at,
        },
      });
      if (!result.ok) setNotice({ id: row.id, ok: false, text: result.message });
      else
        setNotice({
          id: row.id,
          ok: true,
          text: result.changed ? `Recorded as ${status}.` : `Already ${status}.`,
        });
    } catch {
      setNotice({
        id: row.id,
        ok: false,
        text: "We could not confirm the decision. Check the current status before trying again.",
      });
    } finally {
      await reload();
      setSaving(null);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) message.current?.focus();
      });
    }
  };
  if (loading) return <p role="status">Loading waitlist…</p>;
  if (!data) return <ReadFailure retry={reload}>We could not load the waitlist.</ReadFailure>;
  if (!data.admin)
    return (
      <div>
        <h1 className="font-display text-4xl">Waitlist</h1>
        <p className="mt-3 text-muted-foreground">
          This surface is available to Legibility admins only.
        </p>
      </div>
    );
  const feedback = notice && (
    <p
      ref={message}
      role={notice.ok ? "status" : "alert"}
      tabIndex={-1}
      className={`text-sm ${notice.ok ? "" : "text-destructive"}`}
    >
      {notice.text}
    </p>
  );
  const pending = data.rows.filter((r) => r.status === "pending").length;
  return (
    <div>
      <h1 className="font-display text-4xl">Waitlist</h1>
      <div className="mt-6 flex flex-wrap gap-2 font-mono text-xs">
        {(["waitlist", "trials"] as const).map((t) => (
          <button
            type="button"
            key={t}
            aria-pressed={tab === t}
            disabled={!!saving}
            onClick={() => {
              setNotice(null);
              setTab(t);
            }}
            className={`min-h-11 rounded-sm border px-3 py-1.5 ${tab === t ? "border-signal text-signal" : "border-hairline text-muted-foreground hover:text-foreground"}`}
          >
            {t === "waitlist" ? "Waitlist" : "Trials"}
          </button>
        ))}
      </div>
      {tab === "trials" ? (
        <div className="mt-8">
          <Trials />
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-muted-foreground">
            Requests appear newest first. A decision changes the recorded status only. It sends no
            email and starts no trial.{" "}
            {data.rows.length > 0 && (
              <>
                {pending} pending of {data.rows.length} shown.
              </>
            )}
          </p>
          <PageControls
            name="requests"
            page={data}
            disabled={!!saving}
            focusOnLoad={focusPage}
            onChange={(n) => {
              setNotice(null);
              focusPage.current = true;
              void showPage(n);
            }}
          />
          {notice && !data.rows.some((r) => r.id === notice.id) && feedback}
          {data.rows.length === 0 ? (
            <div className="rounded-md border border-hairline bg-surface p-6">
              <div className="font-display text-2xl">Nobody yet.</div>
              <p className="mt-2 text-sm text-muted-foreground">
                A row appears here when someone checks a domain and asks for the read.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline border-y border-hairline">
              {data.rows.map((row) => (
                <li key={row.id} className="space-y-3 py-5 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-sm">{row.email}</div>
                      <div className="mt-1 font-mono text-xs text-muted-foreground">
                        {row.company ?? "no domain"} · {row.source ?? "unknown source"} ·{" "}
                        {utc(row.created_at)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-mono text-xs ${row.status === "approved" ? "text-signal" : "text-muted-foreground"}`}
                      >
                        {row.id === saving ? "Saving…" : row.status}
                      </span>
                      {(["approved", "rejected", "pending"] as const)
                        .filter((s) => s !== row.status)
                        .map((s) => (
                          <button
                            type="button"
                            disabled={!!saving}
                            key={s}
                            onClick={() => void decide(row, s)}
                            className={adminButton}
                            aria-label={`${actions[s]} for ${row.email}`}
                          >
                            {actions[s]}
                          </button>
                        ))}
                    </div>
                  </div>
                  {notice?.id === row.id && feedback}
                  {row.check && (
                    <div className="rounded-sm border border-hairline bg-surface p-3">
                      <p className="font-mono text-xs">
                        {row.check.host} ·{" "}
                        {usedTagCount(row.check)
                          ? "Earlier checker · tag contents unverified"
                          : verdictLabel(
                              row.check.readable,
                              row.check.failure_reason,
                              row.check.detail,
                            )}{" "}
                        · checked {utc(row.check.checked_at)}
                      </p>
                      {!usedTagCount(row.check) && row.check.failure_reason && (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {REASON_COPY[row.check.failure_reason]}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/dashboard/waitlist")({
  component: WaitlistPage,
});
