import { useState, useRef } from "react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Input } from "@/components/ui/input";
import { SubmitAction } from "@/components/SubmitAction";

type DisputeResult = {
  page: string;
  seen: Record<string, string | null>;
  agent: Record<string, string | null>;
  disputes: { topic: string; seen: string | null; agent: string | null; same: boolean }[];
  robots: { allowed: boolean | null; detail: string };
  snapshot: { id: string; url: string; sha256: string; stamped_at: string; json: string } | null;
  seal_error?: string;
  limits: string;
};

export function DisputeCheck() {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DisputeResult | null>(null);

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
        signal: AbortSignal.timeout(20000),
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
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content">
        <section className="band">
          <div className="wrap">
            <h1 className="max-w-[16em]">
              See what an AI shopping agent would take from a shop page
            </h1>
            <p className="lede mt-6 max-w-[38em]">
              Paste a product page or a returns, shipping or checkout terms page. We show what a
              person can read, what an agent can take from the page's own data, and whether the
              shop's robots.txt file asks machines to stay out. One sealed snapshot is free.
            </p>
            <form
              className="mt-8 flex max-w-[40em] flex-col gap-4"
              onSubmit={(e) => void submit(e)}
            >
              <label htmlFor="dispute-url">Shop page address</label>
              <Input
                id="dispute-url"
                ref={input}
                name="url"
                required
                placeholder="https://shop.example/lamp"
              />
              <SubmitAction
                busy={busy}
                working="Checking…"
                noScript="Turn on JavaScript to run this check."
              >
                Check this page
              </SubmitAction>
            </form>
            {error && (
              <p className="mt-6 text-destructive" role="alert">
                {error}
              </p>
            )}
            {result && (
              <div className="mt-10 space-y-6">
                <h2>What we found</h2>
                <table>
                  <thead>
                    <tr>
                      <th>Topic</th>
                      <th>What a person could see</th>
                      <th>What an agent could take</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.disputes.map((row) => (
                      <tr key={row.topic}>
                        <td>{row.topic}</td>
                        <td>{row.seen ?? "none shown"}</td>
                        <td>{row.agent ?? "none shown"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>
                  <strong>robots.txt.</strong> {result.robots.detail}
                </p>
                {result.snapshot ? (
                  <p>
                    Sealed at {result.snapshot.stamped_at}. Hash {result.snapshot.sha256}.{" "}
                    <a className="underline" href={result.snapshot.url}>
                      Open the evidence pack
                    </a>
                    {" · "}
                    <a className="underline" href={result.snapshot.json}>
                      JSON
                    </a>
                  </p>
                ) : (
                  <p>
                    {result.seal_error ??
                      "The comparison is shown. The sealed snapshot could not be kept."}
                  </p>
                )}
                <p>{result.limits}</p>
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
