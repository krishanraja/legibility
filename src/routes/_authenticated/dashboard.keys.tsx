import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDashboardRead } from "@/hooks/use-dashboard-read";
import { useKeyUpdates } from "@/hooks/use-key-updates";
import { SecretKey } from "@/components/SecretKey";
import { ReadFailure } from "@/components/ReadFailure";
import { revealFeedback } from "@/lib/reveal-feedback";
import { useAuth } from "@/lib/auth";
import { measuredRows } from "@/lib/api/internal-accounts";
import { browserClient } from "@/integrations/supabase/client";
import { createApiKey, revokeApiKey } from "@/lib/api/keys.functions";

// A focused status and a simultaneous live update can announce the same
// message twice. Keep live delivery when focus has moved elsewhere.
function revealKeyNotice(message: HTMLParagraphElement | null) {
  if (!message) return;
  if (document.activeElement === document.body) {
    message.setAttribute("aria-live", "off");
    revealFeedback(message);
  } else {
    message.setAttribute("aria-live", "polite");
  }
}

function KeysPage() {
  const { user } = useAuth();
  const id = user?.id;
  const read = useCallback(
    async ({ signal }: { signal: AbortSignal }) => {
      if (!id) throw new Error("Session unavailable.");
      const supabase = await browserClient();
      const result = await supabase
        .from("api_keys")
        .select("id,name,prefix,last_four,last_used_at,revoked_at,created_at", { count: "exact" })
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .retry(false)
        .abortSignal(signal);
      const rows = measuredRows(result);
      if (!rows) throw new Error("Key list unavailable.");
      return rows;
    },
    [id],
  );
  const { data: keys, loading, reload } = useDashboardRead(read);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ key: string; keyId: string } | null>(null);
  const [error, setError] = useState<"creation" | "revocation" | null>(null);

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const resumeRevoke = useRef<string | null>(null);
  function cancelRevoke(keyId: string) {
    resumeRevoke.current = keyId;
    setConfirmId(null);
  }
  const beginUpdate = useKeyUpdates((source) => {
    setFresh(null);
    setConfirmId(null);
    if (source === "hide") return;
    setError(null);
    setNotice(
      source === "tab"
        ? "Your keys changed in another tab. Check the list below."
        : "Check the current key status below.",
    );
    void reload();
  });
  const active = keys?.filter((k) => !k.revoked_at) ?? [];
  // Check the list even on browsers without a channel. Only the exact
  // record returned by creation can unlock this in-memory disclosure.
  const showFresh = fresh && active.some((k) => k.id === fresh.keyId);
  useEffect(() => {
    if (fresh && !busy && keys && !showFresh) {
      setFresh(null);
      setNotice("This key is no longer active. Check the list below.");
    }
  }, [busy, fresh, keys, showFresh]);

  async function onCreate() {
    const update = beginUpdate();
    setBusy(true);
    setNotice("");
    setError(null);
    try {
      const res = await createApiKey({ data: { name: "default" } });
      if (!update.superseded()) {
        setFresh({ key: res.key, keyId: res.keyId });
        update.notify();
      }
      await reload();
    } catch {
      await reload();
      if (!update.superseded()) setError("creation");
    }
    setBusy(false);
  }

  async function onRevoke(id: string) {
    const update = beginUpdate();
    // Losing the response cannot prove the key still works.
    setFresh(null);
    setBusy(true);
    setNotice("");
    setError(null);
    try {
      await revokeApiKey({ data: { id } });
      update.notify();
      // The next Tab should reach the enabled replacement control or the
      // list recovery action. Do not move to the notice mid-refresh.
      await reload();
      setConfirmId(null);
      if (!update.superseded()) setNotice("Key revoked. Calls with this key will be refused.");
    } catch {
      update.notify();
      // The write may have succeeded. Refresh first so focus can leave
      // the old confirmation and the next Tab reaches a valid action.
      await reload();
      setConfirmId(null);
      if (!update.superseded()) setError("revocation");
    }
    setBusy(false);
  }

  return (
    <div>
      <h1 className="font-display text-4xl text-foreground">API keys</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Your secret key (<span className="font-mono">lgk_…</span>) authenticates calls to
        read_product. It is shown once at creation. Store it safely.
      </p>

      {showFresh && (
        <div className="mt-6">
          <SecretKey
            value={fresh.key}
            onHide={() => {
              setFresh(null);
              setError(null);
              setNotice("Key hidden. It cannot be shown again.");
            }}
          />
        </div>
      )}

      <p
        role="status"
        tabIndex={-1}
        ref={notice ? revealKeyNotice : undefined}
        className="mt-2 text-sm"
      >
        {notice}
      </p>
      {error && (
        <div
          role="alert"
          tabIndex={-1}
          ref={revealFeedback}
          className="mt-6 rounded-md border border-signal bg-surface p-4 text-sm text-signal"
        >
          We could not confirm {error === "creation" ? "key creation" : "revocation"}.{" "}
          {!keys
            ? "Reload the list below to check the key status."
            : !active.length
              ? "The list shows no active key."
              : error === "creation"
                ? "If the key below is new and you missed the secret, revoke it and create a replacement."
                : "The list still shows an active key. Check it before trying again."}
        </div>
      )}

      <div className="mt-8">
        <button
          onClick={onCreate}
          disabled={busy || !keys || active.length >= 1}
          className="min-h-11 rounded-sm bg-signal px-4 py-2 font-mono text-sm text-background disabled:opacity-50"
        >
          {loading
            ? "Checking for an active key…"
            : busy
              ? "working…"
              : active.length >= 1
                ? "Active key exists (revoke to replace)"
                : "Create API key"}
        </button>
      </div>

      {!fresh && !error && active.length === 1 && (
        <p className="mt-4 max-w-2xl text-sm">
          Stored your key safely?{" "}
          <Link to="/docs/quickstart" className="underline text-signal">
            Run the Quickstart command
          </Link>{" "}
          to check a barcode. A trusted result uses one read.
        </p>
      )}

      <div className="mt-8 space-y-3">
        {loading ? (
          <div role="status">Loading your keys…</div>
        ) : !keys ? (
          <ReadFailure retry={reload}>We could not load your keys.</ReadFailure>
        ) : keys.length === 0 ? (
          <div className="rounded-md border border-dashed border-hairline bg-surface p-8 text-center font-mono text-xs uppercase tracking-widest text-muted-foreground">
            No keys yet. Create one to start.
          </div>
        ) : (
          keys.map((k) => (
            <div
              key={k.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-hairline bg-surface px-5 py-4"
            >
              <div>
                <div className="font-mono text-sm text-foreground">
                  {k.prefix}…{k.last_four}
                </div>
                <div className="mt-1 font-mono text-xs text-muted-foreground">
                  {k.name} · created {new Date(k.created_at).toLocaleDateString()} ·{" "}
                  {k.last_used_at
                    ? `last used ${new Date(k.last_used_at).toLocaleDateString()}`
                    : "never used"}
                  {k.revoked_at ? " · revoked" : ""}
                </div>
              </div>
              {!k.revoked_at &&
                (confirmId === k.id ? (
                  <div
                    role="group"
                    aria-label="Confirm revocation"
                    className="flex flex-wrap items-center gap-3 text-sm"
                    onKeyDown={(event) => {
                      if (event.key === "Escape" && !busy) {
                        event.preventDefault();
                        cancelRevoke(k.id);
                      }
                    }}
                  >
                    <p id="revoke-warning">Calls using this key will stop immediately.</p>
                    <button
                      type="button"
                      className="min-h-11 px-2 underline"
                      disabled={busy}
                      ref={revealFeedback}
                      aria-describedby="revoke-warning"
                      onClick={() => cancelRevoke(k.id)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="min-h-11 rounded-sm bg-signal px-3 text-background"
                      aria-disabled={busy}
                      aria-busy={busy}
                      aria-describedby="revoke-warning"
                      onClick={() => {
                        if (!busy) void onRevoke(k.id);
                      }}
                    >
                      {busy ? "Revoking…" : "Revoke key"}
                    </button>
                  </div>
                ) : (
                  <button
                    ref={(button) => {
                      if (button && resumeRevoke.current === k.id) {
                        resumeRevoke.current = null;
                        revealFeedback(button);
                      }
                    }}
                    onClick={() => setConfirmId(k.id)}
                    disabled={busy}
                    className="min-h-11 shrink-0 rounded-sm border border-hairline px-3 py-1.5 font-mono text-xs text-muted-foreground hover:border-signal hover:text-foreground disabled:opacity-50"
                  >
                    revoke
                  </button>
                ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/dashboard/keys")({ component: KeysPage });
