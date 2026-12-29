import { useState, useRef } from "react";
import { Input } from "@/components/ui/input";
import { SubmitAction } from "@/components/SubmitAction";

export type DisputeResult = {
  page: string;
  seen: Record<string, string | null>;
  agent: Record<string, string | null>;
  disputes: { topic: string; seen: string | null; agent: string | null; same: boolean }[];
  robots: { allowed: boolean | null; detail: string };
  snapshot: { id: string; url: string; sha256: string; stamped_at: string; json: string } | null;
  seal_error?: string;
  limits: string;
};

const TOPIC: Record<string, string> = {
  price: "Price",
  item: "Item",
  terms: "Terms",
};

export function DisputeCheck({ heading = true }: { heading?: boolean }) {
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
    <div id="check">
      {heading && (
        <>
          <h2 className="max-w-[16em]">Check a shop page</h2>
          <p className="lede mt-4 max-w-[38em]">
            Paste a product page, or a returns, shipping or checkout page. The check reads that page
            when you ask. It is free, and one sealed snapshot is included when the outside clock
            answers.
          </p>
        </>
      )}
      <form className="mt-8 flex max-w-[40em] flex-col gap-4" onSubmit={(e) => void submit(e)}>
        <label htmlFor="dispute-url">Shop page address</label>
        <Input
          id="dispute-url"
          ref={input}
          name="url"
          type="url"
          inputMode="url"
          autoComplete="url"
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
      <div className="mt-6" aria-live="polite">
        {error && (
          <p className="text-destructive" role="alert">
            {error}
          </p>
        )}
        {result && <DisputeResultView result={result} />}
      </div>
    </div>
  );
}

export function DisputeResultView({ result }: { result: DisputeResult }) {
  return (
    <section className="mt-4" aria-labelledby="dispute-result-heading">
      <h2 id="dispute-result-heading">What this page showed</h2>
      <p className="mt-3 max-w-[40em]">{result.page}</p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[36em] border-collapse text-left">
          <caption className="sr-only">
            Price, item and terms, as a person could read them and as an agent could take them
          </caption>
          <thead>
            <tr className="border-b-[3px] border-ink">
              <th scope="col" className="py-3 pr-4">
                Topic
              </th>
              <th scope="col" className="py-3 pr-4">
                What a person could see
              </th>
              <th scope="col" className="py-3 pr-4">
                What an agent could take
              </th>
              <th scope="col" className="py-3">
                Match
              </th>
            </tr>
          </thead>
          <tbody>
            {result.disputes.map((row) => (
              <tr key={row.topic} className="border-b border-hairline align-top">
                <th scope="row" className="py-3 pr-4 font-semibold">
                  {TOPIC[row.topic] ?? row.topic}
                </th>
                <td className="py-3 pr-4">{row.seen ?? "None shown"}</td>
                <td className="py-3 pr-4">{row.agent ?? "None shown"}</td>
                <td className="py-3">{row.same ? "Same" : "Different or missing"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6 max-w-[40em]">
        <strong>robots.txt.</strong> {result.robots.detail}
      </p>
      {result.snapshot ? (
        <p className="mt-4 max-w-[40em]">
          Sealed at {result.snapshot.stamped_at}. Hash{" "}
          <code className="break-all">{result.snapshot.sha256}</code>.{" "}
          <a className="underline" href={result.snapshot.url}>
            Open the evidence pack
          </a>
          {" · "}
          <a className="underline" href={result.snapshot.json}>
            Download the JSON
          </a>
        </p>
      ) : (
        <p className="mt-4 max-w-[40em]">
          {result.seal_error ?? "The comparison is shown. The sealed snapshot could not be kept."}
        </p>
      )}
      <p className="mt-4 max-w-[40em]">{result.limits}</p>
    </section>
  );
}
