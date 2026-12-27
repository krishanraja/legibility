import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { ReadFailure } from "@/components/ReadFailure";
import { SecretKey } from "@/components/SecretKey";
import { useDashboardRead } from "@/hooks/use-dashboard-read";
import { measuredRows } from "@/lib/api/internal-accounts";
import { useKeyUpdates } from "@/hooks/use-key-updates";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import {
  Availability,
  EmailStep,
  Intro,
  ReportCard,
  RunForm,
  Sent,
  Welcome,
  type ReferenceIssue,
  type RunFormValues,
} from "@/components/founding/FoundingViews";
import { browserClient } from "@/integrations/supabase/client";
import { trackGrowth } from "@/lib/analytics";
import { channelLabel } from "@/lib/api/attribution";
import { hasStorefrontSelection, validGtin, VARIANT_MESSAGE } from "@/lib/api/public-reference";
import {
  REFUSALS,
  parseFoundingInput,
  verificationOptions,
  type FoundingReport,
} from "@/lib/api/founding";
import {
  claimFoundingEntry,
  getFoundingSetup,
  recordFoundingView,
  runFoundingTest,
  submitFoundingEntry,
  type FoundingWelcome,
} from "@/lib/api/founding.functions";
import { currentTouch } from "@/lib/attribution-client";
import { revealFeedback } from "@/lib/reveal-feedback";
import { useAuth } from "@/lib/auth";
import { pageMeta } from "@/lib/seo";

/**
 * A3: the run-first Founding 200 page. Run the test with no account; see the result inline;
 * then, and only then, an email for a sign-in link; after it, the key and the report.
 */

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

/** Cloudflare Turnstile, the bot challenge. No site key means the test is paused. */
function Challenge({ siteKey, onToken }: { siteKey: string; onToken: (value: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"waiting" | "complete" | "expired" | "failed">("waiting");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const w = window as unknown as { turnstile?: TurnstileApi };
    let alive = true;
    let widget: string | undefined;
    const script = document.createElement("script");
    function finishFailure(reason: "expired" | "failed") {
      if (!alive) return;
      // An old widget can still send a delayed success after expiry.
      alive = false;
      onToken("");
      setState(reason);
    }
    const fail = () => finishFailure("failed");
    const expired = () => finishFailure("expired");
    const timer = setTimeout(fail, 12_000);
    function mount() {
      if (!alive || !box.current || !w.turnstile) return;
      clearTimeout(timer);
      try {
        widget = w.turnstile.render(box.current, {
          sitekey: siteKey,
          size: box.current.clientWidth < 300 ? "compact" : "normal",
          callback: (value: string) => {
            if (alive && value) {
              setState("complete");
              onToken(value);
            }
          },
          "error-callback": fail,
          "expired-callback": expired,
          "timeout-callback": expired,
        });
      } catch {
        fail();
      }
    }
    if (w.turnstile) mount();
    else {
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = mount;
      script.onerror = fail;
      document.head.appendChild(script);
    }
    return () => {
      alive = false;
      clearTimeout(timer);
      script.remove();
      if (widget) w.turnstile?.remove(widget);
    };
  }, [siteKey, onToken, attempt]);
  return (
    <div data-feedback>
      <div ref={box} />
      {attempt > 0 && state === "waiting" && (
        <p role="status" className="text-sm">
          Waiting for verification…
        </p>
      )}
      {attempt > 0 && state === "complete" && (
        <p tabIndex={-1} ref={revealFeedback} className="text-sm">
          Verification complete. You can run the test.
        </p>
      )}
      {(state === "failed" || state === "expired") && (
        <div>
          <p role="alert" className="font-semibold text-destructive">
            {state === "expired"
              ? "Verification expired."
              : "We could not load the verification check."}{" "}
            Your details are still here.
          </p>
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              setState("waiting");
              setAttempt((n) => n + 1);
            }}
          >
            Try verification again
          </button>
        </div>
      )}
    </div>
  );
}

// A signed-in report can arrive after a revocation. Confirm the exact row
// through the account's read policy before mounting the one-time disclosure.
// Keep the report usable on failure. Retry only this read, never the claim.
function IssuedKey({
  keyId,
  value,
  onHide,
}: {
  keyId: string;
  value: string;
  onHide: (changed?: boolean) => void;
}) {
  const read = useCallback(
    async ({ signal }: { signal: AbortSignal }) => {
      const supabase = await browserClient();
      const rows = measuredRows(
        await supabase
          .from("api_keys")
          .select("id, revoked_at", { count: "exact" })
          .eq("id", keyId)
          .retry(false)
          .abortSignal(signal),
      );
      if (!rows || rows.length > 1 || rows.some((row) => row.id !== keyId))
        throw new Error("Key status unavailable.");
      return { active: rows.length === 1 && rows[0].revoked_at === null };
    },
    [keyId],
  );
  const { data, loading, reload } = useDashboardRead(read);
  useEffect(() => {
    if (data && !data.active) onHide(true);
  }, [data, onHide]);
  if (loading) return <p role="status">Checking your key…</p>;
  if (!data)
    return (
      <ReadFailure retry={reload}>We could not confirm that your new key is active.</ReadFailure>
    );
  if (!data.active) return null;
  return <SecretKey value={value} copyLabel="Copy key" onHide={() => onHide()} />;
}

function FoundingPage() {
  const { entry } = Route.useSearch();
  const { user, loading } = useAuth();
  // Unmount the disclosure (and its pending work) as soon as the account
  // or report changes. A stale promise must never restore another account's key.
  return (
    <FoundingSession
      key={`${entry ?? "start"}/${user?.id ?? "visitor"}`}
      entry={entry}
      signedIn={!!user}
      loading={loading}
    />
  );
}
function FoundingSession({
  entry,
  signedIn,
  loading,
}: {
  entry?: string;
  signedIn: boolean;
  loading: boolean;
}) {
  const readSetup = useCallback(
    async ({ signal }: { signal: AbortSignal }) => {
      if (entry) return null;
      const setup = await getFoundingSetup({ signal });
      if (
        typeof setup.autoTrial !== "boolean" ||
        (setup.siteKey !== null && (typeof setup.siteKey !== "string" || !setup.siteKey.trim()))
      ) {
        throw new Error("Test availability unknown.");
      }
      return setup;
    },
    [entry],
  );
  const { data: setup, loading: checking, reload: checkAgain } = useDashboardRead(readSetup);
  const siteKey = setup?.siteKey;
  const [values, setValues] = useState<RunFormValues>({
    input: "",
    use_case: "",
    interface: "rest",
    stores: "",
  });
  const [token, setToken] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [inputError, setInputError] = useState<ReferenceIssue | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [run, setRun] = useState<{
    entryId: string;
    trusted: boolean;
    report: FoundingReport;
  } | null>(null);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [welcome, setWelcome] = useState<FoundingWelcome | null>(null);

  useEffect(() => {
    if (entry) return;
    recordFoundingView().catch(() => undefined);
  }, [entry]);

  const beginUpdate = useKeyUpdates(() => hideKey(true), !!entry && signedIn);
  const claim = useRef<Promise<FoundingWelcome> | null>(null);
  useEffect(() => {
    if (!entry || loading || !signedIn || welcome) return;
    let current = true;
    const update = beginUpdate();
    claim.current ??= claimFoundingEntry({ data: { entryId: entry } });
    claim.current
      .then((result) => {
        if (!current) return;
        if (result.ok && update.superseded()) {
          setWelcome({ ...result, key: null, keyId: null, keyHint: null });
          return;
        }
        if (result.ok && result.key) update.notify();
        setWelcome(result);
      })
      .catch(() => {
        if (current)
          setWelcome({ ok: false, message: "We could not open the report. Reload to try again." });
      })
      .finally(() => {
        claim.current = null;
      });
    return () => {
      current = false;
    };
  }, [beginUpdate, entry, loading, signedIn, welcome]);

  function hideKey(changed = false) {
    setWelcome((previous) =>
      previous?.ok
        ? { ...previous, key: null, keyId: null, keyHint: changed ? null : previous.keyHint }
        : previous,
    );
  }
  async function submitRun(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !token) return;
    setMessage(null);
    const product = parseFoundingInput(values.input);
    const variant = product?.kind === "url" && hasStorefrontSelection(new URL(product.value));
    if (!product || variant || (product.kind === "gtin" && !validGtin(product.value))) {
      const form = e.currentTarget;
      const stayed = form.elements.namedItem("product") === document.activeElement;
      // A changed description or a focus move announces the first error.
      // Another Enter in the same invalid field would otherwise be silent.
      setInputError((previous) => ({
        message: variant
          ? VARIANT_MESSAGE
          : product
            ? "Check the last digit of the barcode. Keep any leading zeroes."
            : REFUSALS.invalid_input,
        repeat: stayed && previous ? previous.repeat + 1 : 0,
      }));
      requestAnimationFrame(() => {
        const field = form.elements.namedItem("product");
        if (
          field instanceof HTMLInputElement &&
          form.isConnected &&
          (document.activeElement === document.body || form.contains(document.activeElement))
        ) {
          field.focus({ preventScroll: true });
          field.scrollIntoView({ block: "center" });
        }
      });
      return;
    }
    setBusy(true);
    try {
      const r = await runFoundingTest({ data: { ...values, input: product.value, token } });
      if (!r.ok) {
        setMessage(r.message);
        return;
      }
      setRun({ entryId: r.entryId, trusted: r.trusted, report: r.report });
      const touch = currentTouch();
      trackGrowth("test_run", touch?.invitation_id, channelLabel(touch));
    } catch {
      setMessage("That did not work. Try again.");
    } finally {
      setBusy(false);
      setToken("");
      setResetKey((k) => k + 1);
    }
  }

  async function submitEmail(e: FormEvent) {
    e.preventDefault();
    if (!run || busy) return;
    const address = email.trim().toLowerCase();
    setBusy(true);
    setMessage(null);
    try {
      const touch = currentTouch();
      const supabase = await browserClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: verificationOptions(window.location.origin, run.entryId, touch),
      });
      if (error) {
        setMessage("The link could not be sent. Check the address and try again.");
        return;
      }
      setSent(address);
      void submitFoundingEntry({ data: { entryId: run.entryId } })
        .then((result) => {
          if (result.ok) trackGrowth("generate_lead", touch?.invitation_id, channelLabel(touch));
        })
        .catch(() => undefined);
    } catch {
      setMessage("We could not confirm the email. Check your inbox before trying again.");
    } finally {
      setBusy(false);
    }
  }

  const input = welcome?.ok ? parseFoundingInput(welcome.input.value) : null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main data-feedback id="main-content" className="reading wrap band space-y-10">
        {entry ? (
          <h1 className="max-w-[16em]">Your saved product test</h1>
        ) : setup?.siteKey ? (
          <Intro autoTrial={setup.autoTrial} />
        ) : (
          <Availability
            state={checking ? "checking" : setup ? "paused" : "unavailable"}
            retry={checkAgain}
          />
        )}
        {entry && welcome?.ok && input ? (
          <Welcome
            disclosure={
              welcome.key && welcome.keyId ? (
                <IssuedKey
                  key={welcome.keyId}
                  keyId={welcome.keyId}
                  value={welcome.key}
                  onHide={hideKey}
                />
              ) : null
            }
            access={welcome.access}
            trialUnconfirmed={welcome.trialUnconfirmed}
            keyHint={welcome.keyHint}
            input={input}
            report={welcome.report}
            trusted={welcome.trusted}
            contact={welcome.contact}
          />
        ) : entry && welcome && !welcome.ok ? (
          <div>
            <p
              role="alert"
              tabIndex={-1}
              ref={revealFeedback}
              className="font-semibold text-destructive"
            >
              {welcome.message}
            </p>
            <a className="inline-flex min-h-11 items-center underline" href="/founding-200">
              Start another test
            </a>
            <a className="ml-5 inline-flex min-h-11 items-center underline" href="/dashboard/keys">
              Manage your keys
            </a>
          </div>
        ) : entry && !signedIn && !loading ? (
          <div>
            <p role="status" className="text-sm text-muted-foreground">
              This report is private. Open the latest sign-in link from your email.
            </p>
            <a href="/founding-200" className="inline-flex min-h-11 items-center underline">
              Start another test
            </a>
            <a className="ml-5 inline-flex min-h-11 items-center underline" href="/dashboard/keys">
              Manage your keys
            </a>
          </div>
        ) : entry ? (
          <p role="status">Opening your saved report…</p>
        ) : run ? (
          <div className="space-y-6">
            <ReportCard focus report={run.report} trusted={run.trusted} />
            {sent ? (
              <Sent address={sent} />
            ) : (
              <EmailStep
                email={email}
                onEmail={(value) => {
                  setEmail(value);
                  setMessage(null);
                }}
                onSubmit={submitEmail}
                busy={busy}
              />
            )}
            {message && (
              <p
                role="alert"
                ref={revealFeedback}
                tabIndex={-1}
                className="font-semibold text-destructive"
              >
                {message}
              </p>
            )}
          </div>
        ) : siteKey ? (
          <RunForm
            values={values}
            inputError={inputError}
            onChange={(next) => {
              if (next.input !== values.input) setInputError(null);
              setValues(next);
              setMessage(null);
            }}
            onSubmit={submitRun}
            busy={busy}
            disabled={!token}
            message={message}
            challenge={<Challenge key={resetKey} siteKey={siteKey} onToken={setToken} />}
          />
        ) : null}
      </main>
      <SiteFooter />
    </div>
  );
}

export const Route = createFileRoute("/founding-200")({
  validateSearch: (search: Record<string, unknown>): { entry?: string } =>
    typeof search.entry === "string" && /^[0-9a-f-]{36}$/.test(search.entry)
      ? { entry: search.entry }
      : {},
  head: () => ({
    meta: pageMeta({
      title: "The Founding 200 · Legibility",
      description:
        "Try a product URL or barcode without an account. See the result before you request an API key.",
      path: "/founding-200",
    }),
  }),
  component: FoundingPage,
});
