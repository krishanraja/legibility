import { useEffect, useRef, useState, type ReactNode } from "react";
import { Comparison } from "@/components/evidence/Comparison";
import { atTime } from "@/components/sealed/format";
import { SubmitAction } from "@/components/SubmitAction";
import { buttonVariants } from "@/components/ui/button";
import type { DisputeNote } from "@/lib/api/capture-compare";
import { useAuth } from "@/lib/auth";

export type DisputeResult = {
  page: string;
  disputes: DisputeNote[];
  robots: { allowed: boolean | null; detail: string };
  snapshot: { id: string; url: string; sha256: string; stamped_at: string; json: string } | null;
  seal_error?: string;
  limits: string;
};

/** The free check: the reason and the form in the first band, and the answer in the next one. */
export function DisputeCheck({ title, children }: { title: string; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DisputeResult | null>(null);
  const { nextCheck } = useAuth();

  // "Check this site again" on the dashboard brings the address here without putting it in the URL.
  useEffect(() => {
    if (!nextCheck?.current || !input.current) return;
    input.current.value = `https://${nextCheck.current.host}/`;
    nextCheck.current = null;
    input.current.focus();
  }, [nextCheck]);

  useEffect(() => {
    if (result) answer.current?.focus();
  }, [result]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !input.current) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/dispute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: input.current.value }),
        signal: AbortSignal.timeout(45_000),
      });
      const body = (await res.json()) as DisputeResult & { message?: string };
      if (res.status !== 200) {
        setError(body.message ?? "We could not check that page. Please try again.");
        return;
      }
      setResult(body);
    } catch {
      setError("We could not finish the check. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="band band-ink" id="check">
        <div className="wrap">
          <h1 className="headline-band max-w-[13em]">{title}</h1>
          <div className="hero-two mt-8">
            <div>{children}</div>
            <div>
              <div className="check-label">
                <label htmlFor="dispute-url">Shop page address</label>
              </div>
              <div className="check-joined">
                <form onSubmit={(e) => void submit(e)}>
                  <input
                    id="dispute-url"
                    ref={input}
                    name="url"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    className="text-foreground"
                    placeholder="shop.example/lamp"
                    aria-describedby="dispute-help"
                    aria-invalid={error ? true : undefined}
                  />
                  <SubmitAction
                    busy={busy}
                    working="Reading the page…"
                    noScript="Turn on JavaScript to run this check."
                  >
                    Check this page
                  </SubmitAction>
                </form>
              </div>
              <p id="dispute-help">
                Free, with no account. The record is kept for good, and anyone with its link can
                open it.
              </p>
              {error && (
                <p className="mt-4 bg-background p-4 font-[650] text-destructive" role="alert">
                  {error}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
      {result && (
        <section
          ref={answer}
          tabIndex={-1}
          aria-labelledby="dispute-result-heading"
          className="band outline-none"
        >
          <div className="wrap">
            <DisputeResultView result={result} />
          </div>
        </section>
      )}
    </>
  );
}

export function DisputeResultView({ result }: { result: DisputeResult }) {
  return (
    <>
      <h2 id="dispute-result-heading">What this page showed</h2>
      <p className="mt-3 max-w-[40em] break-words">{result.page}</p>
      <div className="mt-6">
        <Comparison notes={result.disputes} />
      </div>
      {result.snapshot ? (
        <div className="mt-8">
          <p className="max-w-[40em]">
            An outside clock signed this record at {atTime(result.snapshot.stamped_at)}. Keep the
            link, because it is the only way back to the pack.
          </p>
          <a
            className={buttonVariants({ variant: "gold", size: "lg", className: "mt-5" })}
            href={result.snapshot.url}
          >
            Open the evidence pack
          </a>
        </div>
      ) : (
        <p className="mt-8 max-w-[40em]" role="status">
          {result.seal_error ?? "The comparison is shown, but the record could not be kept."}
        </p>
      )}
      <p className="mt-6 max-w-[40em]">{result.robots.detail}</p>
      <p className="mt-4 max-w-[40em]">{result.limits}</p>
    </>
  );
}
