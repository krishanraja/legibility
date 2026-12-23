import type { FormEvent, ReactNode } from "react";

import { ReadFailure } from "@/components/ReadFailure";
import { revealFeedback } from "@/lib/reveal-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  COPY,
  curlFor,
  mcpConfigFor,
  offerText,
  type FoundingInput,
  type FoundingReport,
} from "@/lib/api/founding";

/**
 * A3: the Founding 200 page's views. Pure: each takes props and renders, so every state the
 * page can show is rendered and checked in the tests (no booking link, no em dash, no promise
 * beyond the offer). The route (src/routes/founding-200.tsx) holds the state and calls the
 * server.
 */

// An initial setup state is not feedback on a submission. Leave focus
// with the visitor and keep a useful route open if setup never finishes.
export function Availability({
  state,
  retry,
}: {
  state: "checking" | "unavailable" | "paused";
  retry: () => Promise<void>;
}) {
  return (
    <div>
      <h1 className="font-display text-4xl">Test a product</h1>
      <div className="mt-4">
        {state === "unavailable" ? (
          <ReadFailure retry={retry}>
            We could not confirm whether the product test is available.
          </ReadFailure>
        ) : (
          <p role="status">
            {state === "paused"
              ? "The product test is paused."
              : "Checking whether the product test is available…"}
          </p>
        )}
      </div>
      <p className="mt-4 max-w-xl text-muted-foreground">
        The Quickstart shows how to read a barcode with an API key. Each trusted result uses one
        read.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-6">
        <a
          href="/docs/quickstart"
          className="inline-flex min-h-11 items-center text-signal underline underline-offset-4"
        >
          Open the Quickstart
        </a>
        <a href="/" className="inline-flex min-h-11 items-center underline underline-offset-4">
          Check a homepage for free
        </a>
      </div>
    </div>
  );
}

/** `autoTrial` is FOUNDING_AUTO_TRIAL as the server reads it; the offer follows it. */
export function Intro({ autoTrial = false }: { autoTrial?: boolean }) {
  return (
    <header>
      <h1 className="font-display text-5xl">{COPY.title}</h1>
      <p className="mt-4 text-lg text-foreground">{COPY.lead}</p>
      <p className="mt-4 text-muted-foreground">{offerText(autoTrial)}</p>
      <p className="mt-3 text-sm text-muted-foreground">{COPY.scope}</p>
    </header>
  );
}

export type ReferenceIssue = { message: string; repeat: number };
export type RunFormValues = {
  input: string;
  use_case: string;
  interface: "rest" | "mcp";
  stores: string;
};

export function RunForm({
  values,
  onChange,
  onSubmit,
  busy,
  disabled = false,
  inputError,
  message,
  challenge,
}: {
  values: RunFormValues;
  onChange: (v: RunFormValues) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  /** Wait for verification before enabling submission. */
  disabled?: boolean;
  inputError?: ReferenceIssue | null;
  message: string | null;
  challenge: ReactNode;
}) {
  const set = (k: keyof RunFormValues) => (e: { target: { value: string } }) =>
    onChange({ ...values, [k]: e.target.value });
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block">
        <span
          id="product-label"
          className="font-mono text-xs uppercase tracking-widest text-muted-foreground"
        >
          One product URL or barcode
        </span>
        <Input
          required
          readOnly={busy}
          maxLength={2048}
          autoCapitalize="none"
          spellCheck={false}
          name="product"
          aria-labelledby="product-label"
          aria-invalid={inputError ? true : undefined}
          aria-describedby={inputError ? "reference-error reference-note" : "reference-note"}
          value={values.input}
          onChange={set("input")}
          placeholder="https://shop.example/item"
          className="mt-2 min-h-11 bg-background"
        />
        {inputError && (
          <span
            id="reference-error"
            key={inputError.repeat}
            role={inputError.repeat ? "alert" : undefined}
            className="mt-2 block text-sm text-signal"
          >
            {inputError.message}
          </span>
        )}
        <span id="reference-note" className="mt-2 block text-sm text-muted-foreground">
          Use a public https:// link or the full barcode. Leave out private details. We save the
          input and result for the report.
        </span>
      </label>
      <label className="block">
        <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          What you are building (optional)
        </span>
        <Input
          readOnly={busy}
          maxLength={2000}
          value={values.use_case}
          onChange={set("use_case")}
          placeholder="A comparison agent for outdoor gear"
          className="mt-2 min-h-11 bg-background"
        />
      </label>
      <fieldset disabled={busy}>
        <legend className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          How you will call it
        </legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {(["rest", "mcp"] as const).map((v) => (
            <label key={v} className="flex min-h-11 cursor-pointer items-center gap-2">
              <input
                type="radio"
                className="size-5 cursor-pointer accent-signal"
                name="interface"
                value={v}
                checked={values.interface === v}
                onChange={() => onChange({ ...values, interface: v })}
              />
              {v === "rest" ? "REST" : "MCP"}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Which stores matter to you (optional)
        </span>
        <Input
          readOnly={busy}
          maxLength={500}
          value={values.stores}
          onChange={set("stores")}
          placeholder="Shopify stores, a few big retailers"
          className="mt-2 min-h-11 bg-background"
        />
      </label>
      {challenge}
      <Button
        type="submit"
        disabled={busy || disabled}
        className="min-h-11 h-auto bg-signal text-background hover:bg-signal/90"
      >
        {busy ? "Running the test" : "Run the test"}
      </Button>
      {message && (
        <p role="alert" ref={revealFeedback} tabIndex={-1} className="text-sm text-signal">
          {message}
        </p>
      )}
    </form>
  );
}

function price(r: FoundingReport) {
  if (!r.price || r.price.low === null) return "no price band";
  const { low, high, currency } = r.price;
  return `${low}${high !== null && high !== low ? ` to ${high}` : ""} ${currency ?? ""}`.trim();
}

export function ReportCard({
  report,
  trusted,
  focus = false,
}: {
  report: FoundingReport;
  trusted: boolean;
  focus?: boolean;
}) {
  return (
    <div className="rounded-md border border-hairline bg-surface p-5">
      <h2 ref={focus ? revealFeedback : undefined} tabIndex={-1} className="font-display text-2xl">
        {report.title ?? "No product returned"}
      </h2>
      <p className="mt-2 text-sm">
        Free test.{" "}
        {report.as_of
          ? `Observed ${new Date(report.as_of).toISOString().slice(0, 16).replace("T", " ")} UTC.`
          : "Observation time unavailable."}
      </p>
      {report.tested && (
        <p className="mt-2 text-sm [overflow-wrap:anywhere]">
          {report.tested.kind === "url" ? (
            <>
              {report.sourcePage ? "Page requested" : "Page tested"} ·{" "}
              <a
                className="underline underline-offset-4"
                href={report.tested.value}
                target="_blank"
                rel="noreferrer noopener"
              >
                {report.tested.value}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </>
          ) : (
            <>Barcode tested · {report.tested.value}</>
          )}
          {report.sourcePage && (
            <span className="block">
              Source after redirect ·{" "}
              <a
                className="underline underline-offset-4"
                href={report.sourcePage}
                target="_blank"
                rel="noreferrer noopener"
              >
                {report.sourcePage}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </span>
          )}
          {report.fromCache && (
            <span className="block text-muted-foreground">
              From the product cache. The store may have changed since this observation.
            </span>
          )}
        </p>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
        <dt>brand</dt>
        <dd className="text-foreground">{report.brand ?? "none"}</dd>
        <dt>price band</dt>
        <dd className="text-foreground">{price(report)}</dd>
        <dt>availability</dt>
        <dd className="text-foreground">{report.availability ?? "unknown"}</dd>
        <dt>confidence</dt>
        <dd className="text-foreground">{report.confidence ?? "none"}</dd>
        <dt>method</dt>
        <dd className="text-foreground">{report.method ?? "none"}</dd>
        <dt>cost to Legibility</dt>
        <dd className="text-foreground">{report.cost_usd} USD</dd>
      </dl>
      <p className="mt-4 text-sm text-muted-foreground">
        {trusted ? COPY.fitNote : COPY.nonFitNote}
      </p>
    </div>
  );
}

export function EmailStep({
  email,
  onEmail,
  onSubmit,
  busy,
}: {
  email: string;
  onEmail: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  busy: boolean;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm text-muted-foreground">{COPY.emailAsk}</p>
      <div className="check-fields">
        <Input
          required
          type="email"
          readOnly={busy}
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={(e) => onEmail(e.target.value)}
          aria-label="Your email"
          className="bg-background"
        />
        <Button
          type="submit"
          disabled={busy}
          variant="outline"
          className="min-h-11 h-auto whitespace-normal"
        >
          {busy ? "Sending" : "Send me the link"}
        </Button>
      </div>
    </form>
  );
}

export function Sent({ address }: { address?: string }) {
  return (
    <p role="status" tabIndex={-1} ref={revealFeedback} className="text-sm text-foreground">
      {address && (
        <>
          We requested a sign-in link for <strong>{address}</strong>.{" "}
        </>
      )}
      {COPY.sent}
    </p>
  );
}

export function Welcome({
  disclosure,
  access,
  trialUnconfirmed,
  keyHint,
  input,
  report,
  trusted,
  contact,
}: {
  disclosure?: ReactNode;
  access?: { plan: string; included: number; used: number; allowed: boolean } | null;
  trialUnconfirmed?: boolean;
  keyHint: string | null;
  input: FoundingInput;
  report: FoundingReport;
  trusted: boolean;
  contact: string | null;
}) {
  const shown = "lgk_your_key";
  return (
    <div className="space-y-6">
      {disclosure ?? (
        <p
          role="status"
          tabIndex={-1}
          ref={revealFeedback}
          className="text-sm text-muted-foreground"
        >
          {keyHint
            ? `Your existing key is ${keyHint}. We cannot display it again.`
            : "Check whether you have an active key."}{" "}
          <a href="/dashboard/keys" className="underline">
            Manage your keys
          </a>
        </p>
      )}
      <div className="text-sm">
        {trialUnconfirmed && (
          <p role="alert" className="mb-2 text-signal">
            We could not confirm the trial. Check your current allowance before making more reads.
          </p>
        )}
        {access ? (
          <p>
            {access.plan === "trial"
              ? access.allowed
                ? "Trial active."
                : "Trial limit reached."
              : `Your plan is ${access.plan === "free" ? "Free" : access.plan}.`}{" "}
            {access.used.toLocaleString("en-US")} of {access.included.toLocaleString("en-US")}{" "}
            included reads used.
          </p>
        ) : (
          <p role="alert">We could not confirm your current allowance.</p>
        )}
        <a href="/dashboard/billing" className="underline">
          View billing and limits
        </a>
      </div>
      <ReportCard report={report} trusted={trusted} />
      <p className="text-sm text-muted-foreground">
        These examples contain a placeholder. Set LEGIBILITY_API_KEY in your terminal or replace
        lgk_your_key in a private MCP configuration.
      </p>
      <div>
        <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          The same read from your terminal
        </div>
        <pre
          role="group"
          aria-label="Product read command"
          tabIndex={0}
          className="mt-2 overflow-x-auto rounded-md border border-hairline bg-surface p-4 font-mono text-xs"
        >
          {curlFor(input, "$LEGIBILITY_API_KEY")}
        </pre>
      </div>
      <div>
        <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Or as an MCP server
        </div>
        <pre
          role="group"
          aria-label="MCP client settings"
          tabIndex={0}
          className="mt-2 overflow-x-auto rounded-md border border-hairline bg-surface p-4 font-mono text-xs"
        >
          {mcpConfigFor(shown)}
        </pre>
      </div>
      {trusted && contact && (
        <p className="text-sm text-muted-foreground">{COPY.callOffer(contact)}</p>
      )}
    </div>
  );
}
