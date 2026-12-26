import { CheckChange } from "@/components/CheckChange";
import { fromHistory } from "@/components/check-change";
import { ArrowRight, Plus } from "lucide-react";
import { CheckEvidence } from "@/components/CheckEvidence";
import { verdictHeadline } from "@/lib/api/cohort";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SubmitAction } from "@/components/SubmitAction";
import { capture, trackGrowth } from "@/lib/analytics";
import { planRate } from "@/lib/api/billing-display";
import { channelLabel } from "@/lib/api/attribution";
import { currentTouch } from "@/lib/attribution-client";
import { demoCurl } from "@/config/product";
import { normaliseDomainInput } from "@/lib/api/readability";
import { checkResult, savedCheck, type CheckResult } from "@/lib/api/check-result";
import { HOMEPAGE_CHECKS_PER_MINUTE, retryNotice } from "@/lib/api/rate-limit";
import { focusFeedback, revealFeedback } from "@/lib/reveal-feedback";
import calibration from "@/data/calibration.json";
import plansData from "@/data/plans.json";
import type { Destination } from "@/components/auth/destination";
import { AuthModal } from "@/components/auth/AuthModal";
import { useAuth } from "@/lib/auth";
import { useCheckout } from "@/hooks/use-checkout";
import { pageMeta } from "@/lib/seo";
import { frontPageData } from "@/lib/api/visits.functions";
import { ShopperPage } from "@/components/shopper/ShopperPage";

/**
 * The front page argues one position: a lot of the web cannot be read by a machine, and
 * that is measurable. It is written for a commercial buyer, not a developer. Developers are
 * served in /docs and deliberately do not shape this page.
 *
 * The primary action is a verdict about the reader's own domain, not a signup and not a
 * demo. That is the whole conversion mechanism: it produces a finding, the finding produces
 * the reaction, and because the tool is the product demonstrating itself, the page cannot
 * overclaim without being caught within seconds.
 *
 * The evaluation copy distinguishes a historical record from current accuracy.
 * The public file and the metrics page both reject non-test or incomplete records.
 */

export const Route = createFileRoute("/")({
  // The record of where our own AI shopper stopped, or null while that page is switched off
  // (LEGIBILITY_VISITS) and the older front page below shows. If the record cannot be fetched
  // the older page shows too, so the front door never opens on an error.
  loader: async () => {
    try {
      return await frontPageData();
    } catch {
      return null;
    }
  },
  // The record changes when the shopper next goes out, not while somebody reads it. Without this
  // every link to a part of the page, and every shop looked up, would fetch the whole record again.
  staleTime: 10 * 60_000,
  head: ({ loaderData }) => {
    if (loaderData) {
      // Counted from the record, like every figure on the page itself.
      const shops = loaderData.answers.filter((a) => a.visited).length;
      return {
        meta: pageMeta({
          title: "Legibility · Where an AI shopper stopped at online shops",
          description: shops
            ? `An AI shopper went to ${shops} online ${shops === 1 ? "shop" : "shops"}. Read where it stopped at each one, step by step, with the limits of the trial and the count by step.`
            : "Legibility sends an AI shopper to online shops and records, step by step, where it could and could not get on with buying.",
          path: "/",
        }),
      };
    }
    return oldHead();
  },
  component: FrontPage,
});

/** The front page: the shopper's record when there is one to draw, the older page when not. */
function FrontPage() {
  const data = Route.useLoaderData();
  return data ? <ShopperPage answers={data.answers} limits={data.limits} /> : <Index />;
}

/** The head of the older front page, with its FAQ for answer engines. */
function oldHead() {
  return {
    meta: pageMeta({
      title: "Legibility · Can a machine read your website?",
      description:
        "Check your homepage for structured data before scripts run. See which markup LegibilityBot found and what to check next. Method and sample sizes published with every figure.",
      path: "/",
    }),
    // FAQPage structured data. Mirrors the on-page FAQ below question for question: answer
    // engines quote this verbatim, so a version that drifts from the page is a version that
    // gets quoted wrongly. An earlier revision claimed an unblocker as a live data source
    // while it was switched off, which is exactly the failure this mirroring prevents.
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.map(([q, a]) => ({
            "@type": "Question",
            name: q,
            acceptedAnswer: { "@type": "Answer", text: a },
          })),
        }),
      },
    ],
  };
}

/**
 * The FAQ, defined once and rendered twice: as the visible list and as the JSON-LD above.
 * A previous version kept two hand-maintained copies that had drifted to six questions
 * versus seven, with two answers differing in substance, under a comment claiming they
 * matched.
 */
const FAQ: [string, string][] = [
  [
    "What does the check cover?",
    "LegibilityBot requests your homepage and looks for markup in the HTML before scripts run. We look for typed JSON-LD or at least two different Open Graph fields with values. If the page describes one product, that product also needs a price and a stock status. We do not run the page’s JavaScript.",
  ],
  [
    "Will an AI assistant recommend my products?",
    "This check cannot predict that. A homepage can contain useful information about your business while individual product pages lack prices or stock details. Check those pages separately.",
  ],
  [
    "Does an inconclusive result mean I should change my site?",
    "No. An interrupted request or an unavailable robots.txt file can prevent a check. Try again before changing your site.",
  ],
  [
    "What does the product API’s confidence score mean?",
    "A score of 0.7 is the minimum for a trusted read. The score describes the product match. It cannot confirm that the seller still offers a particular price or has stock. Check the item, variant and offer with the seller before buying.",
  ],
  [
    "Does the homepage check respect robots.txt?",
    "Yes. We stop if the rules prohibit access or if we cannot verify them. We check the destination again after a redirect.",
  ],
  [
    "Can I ask for a page to be removed?",
    "Yes. File a takedown at https://legibility.io/takedown. Our response target is 24 hours.",
  ],
  [
    "Is there an API?",
    "Yes. Developers can look up individual products over REST or MCP. Each trusted read counts towards the plan allowance. See https://legibility.io/docs.",
  ],
];

const percent = new Intl.NumberFormat("en-GB", {
  style: "percent",
  maximumFractionDigits: 6,
}).format;

// A new evaluation can supersede the restored record without publishing
// per-product counts. Never carry the previous denominator into a later run.
function MatchContext({ sample }: { sample: { products: number; accepted: number } | null }) {
  return (
    <>
      <p className="mt-3">
        {calibration.restored ? "We restored a test record" : "The test record"} dated{" "}
        {calibration.recorded_at} {calibration.restored ? "covering" : "covers"} {calibration.n}{" "}
        items.{" "}
        {sample && (
          <>
            Of {sample.products} products, {sample.accepted} cleared the threshold. The other{" "}
            {sample.products - sample.accepted} did not.{" "}
          </>
        )}
        Precision among accepted matches was {percent(calibration.precision_at_gate)}. This test
        cannot establish accuracy for your catalogue today.
      </p>
      <details className="group mt-3">
        <summary className="min-h-11 cursor-pointer py-2 text-signal underline underline-offset-4">
          See which results counted
        </summary>
        {sample && (
          <p className="mt-2">
            The test also included {calibration.n - sample.products} examples to reject. A missing
            price could still pass. The rules did not require a matching brand, currency or upper
            price.
          </p>
        )}
        <p className="mt-2">
          The Wilson lower bound for precision was {percent(calibration.precision_wilson_low)}.
          Expected calibration error across all scores was {percent(calibration.ece)}. The version
          tested was <code className="break-words">{calibration.calibration_version}</code>.
        </p>
      </details>
    </>
  );
}

// Announce the new outcome once in its live region, then let the visitor
// tab from the short heading to the available actions.
function revealReceipt(heading: HTMLHeadingElement | null) {
  revealFeedback(heading);
  if (heading && heading === document.activeElement) {
    heading.parentElement?.scrollIntoView({ block: "nearest" });
  }
}

// Keep the address and time with the verdict. A long domain may wrap
// over many lines. When space runs out, prioritise the focused heading.
function revealVerdict(heading: HTMLHeadingElement | null) {
  if (!heading?.parentElement || !focusFeedback(heading)) return;
  const bar = document.querySelector(".public-header");
  const inset =
    bar && getComputedStyle(bar).position === "sticky" ? bar.getBoundingClientRect().height : 0;
  const card = heading.parentElement.getBoundingClientRect();
  const title = heading.getBoundingClientRect();
  const gap = 12;
  const earliest = title.bottom - (window.innerHeight - inset - 2 * gap);
  const address = heading.previousElementSibling?.getBoundingClientRect().top ?? card.top;
  const start = earliest <= address ? Math.max(card.top, earliest) : title.top;
  window.scrollBy({ top: start - inset - gap, behavior: "instant" });
}

function showDomainError(message: HTMLParagraphElement | null) {
  message?.scrollIntoView({ block: "nearest" });
}

function DomainChecker({
  initialDomain,
  earlier,
  onSignIn,
}: {
  initialDomain?: string;
  earlier?: ReturnType<typeof fromHistory>;
  onSignIn: (address?: string) => void;
}) {
  const { user } = useAuth();
  const [invalidDomain, setInvalidDomain] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!initialDomain) return;
    // Let route focus and scroll restoration settle before bringing both
    // controls into view. The visitor reviews and submits the check.
    const frame = requestAnimationFrame(() => {
      const field = input.current;
      if (field && (document.activeElement === document.body || field === document.activeElement)) {
        field.focus({ preventScroll: true });
        // A long dashboard can leave a scroll offset below the checker.
        // Start with the heading, then move only if the submit action needs it.
        window.scrollTo({ top: 0, behavior: "instant" });
        field.form?.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [initialDomain]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !input.current) return;
    // Use the actual field, including text entered before hydration.
    const domain = input.current.value;
    setInvalidDomain(false);
    setBusy(true);
    setError(null);
    setResult(null);
    capture("check_submitted");
    try {
      const target = normaliseDomainInput(domain);
      if ("error" in target) {
        setInvalidDomain(true);
        input.current.focus();
        setError(target.error);
        capture("check_failed", { error: "bad_domain" });
        return;
      }
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain: target.host }),
        signal: AbortSignal.timeout(16000),
      });
      if (res.status !== 200) {
        setError(retryNotice(res, "checks") ?? "We could not check that homepage. Try again.");
        capture("check_failed", {
          error: res.status === 429 ? "rate_limited" : "unavailable",
          status: res.status,
        });
        return;
      }
      const stamp = Date.parse(res.headers.get("date") ?? "");
      const verdict = checkResult(
        await res.json(),
        domain,
        Number.isFinite(stamp) ? stamp : Date.now(),
      );
      if (!verdict) {
        setError("We could not verify the response. Please check again.");
        capture("check_failed", { error: "invalid_response" });
      } else {
        setResult(verdict);
        // The verdict and its reason are the properties that make this measurable: the
        // conversion thesis is that an unreadable result converts better than a readable
        // one, and without these two the funnel cannot be split to find out.
        capture("check_returned", {
          readable: verdict.readable,
          reason: verdict.reason ?? "none",
          method: verdict.method,
        });
      }
    } catch {
      setError("We could not complete the check. Try again.");
      capture("check_failed", { error: "network" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-feedback className="mt-6 lg:mt-9">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <label htmlFor="homepage-domain" className="font-medium">
          Your domain
        </label>
        <span id="check-terms" className="text-muted-foreground">
          Free. No sign-in needed.
        </span>
      </div>
      <form onSubmit={submit} className="check-fields" aria-busy={busy}>
        <Input
          id="homepage-domain"
          ref={input}
          autoComplete={initialDomain ? "off" : undefined}
          required
          readOnly={busy}
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={initialDomain}
          onChange={() => {
            setInvalidDomain(false);
            setError(null);
            setResult(null);
          }}
          placeholder="yourbrand.com"
          inputMode="url"
          maxLength={253}
          aria-invalid={invalidDomain || undefined}
          aria-errormessage={invalidDomain ? "domain-error" : undefined}
          aria-describedby={error && !invalidDomain ? "domain-error check-terms" : "check-terms"}
          className="min-h-11 bg-surface font-mono"
        />
        <SubmitAction
          busy={busy}
          working="Reading…"
          noScript="Enable JavaScript to check this homepage. No address has been sent."
        >
          Check homepage
        </SubmitAction>
      </form>

      {error && (
        <p
          role="alert"
          id="domain-error"
          tabIndex={invalidDomain ? undefined : -1}
          ref={invalidDomain ? showDomainError : revealFeedback}
          className="mt-4 text-sm text-signal"
        >
          {error}
        </p>
      )}

      {result && (
        <div className="mt-6 rounded-md border border-hairline bg-surface p-[min(1rem,5vw)] sm:p-[min(1.5rem,5vw)] wrap-anywhere">
          <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">
            <span>{result.host}</span>
            <span>
              {new Date(result.checked_at).toISOString().slice(0, 16).replace("T", " ")} UTC
            </span>
          </div>

          <h2
            aria-describedby="check-guidance"
            tabIndex={-1}
            ref={revealVerdict}
            className="font-display mt-3 text-3xl text-foreground"
          >
            {verdictHeadline(result.readable, result.reason, "this homepage", result.detail)}
          </h2>

          <CheckEvidence
            readable={result.readable}
            reason={result.reason}
            method={result.method}
            detail={result.detail}
            guidanceId="check-guidance"
          />
          <CheckChange before={earlier} after={result} />

          <div className="mt-5 border-t border-hairline pt-4">
            {result.signature ? (
              <>
                <p id="save-purpose" className="mb-4 text-sm text-muted-foreground">
                  Save this check to your history and get a copy by email. We’ll link this result to
                  the address you enter.
                </p>
                <CaptureEmail key={user?.id ?? "visitor"} result={result} onSignIn={onSignIn} />
              </>
            ) : (
              <p role="status" className="text-sm">
                Saving and email are unavailable. You can still copy the result above.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// A fresh suggestion is optional. No account service is needed for a
// recipient the visitor enters. Never overwrite a draft with a late reply.
async function confirmedAddress(owner: string, signal: AbortSignal) {
  try {
    const { getSaveRecipient } = await import("@/lib/api/checks.functions");
    if (signal.aborted) return null;
    const who = await getSaveRecipient({
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    return who.id === owner ? who.address : null;
  } catch {
    return null;
  }
}

function CaptureEmail({
  result,
  onSignIn,
}: {
  result: CheckResult;
  onSignIn: (address?: string) => void;
}) {
  const { user } = useAuth();
  const owner = user?.id;
  const [suggestion, setSuggestion] = useState<string | null>(null);
  // An empty string means the visitor deliberately cleared a suggestion.
  const [draft, setDraft] = useState<string | null>(null);
  const email = draft ?? suggestion ?? "";
  const sending = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    if (owner)
      void confirmedAddress(owner, controller.signal).then((value) => {
        if (!controller.signal.aborted) setSuggestion(value);
      });
    return () => {
      controller.abort();
      sending.current?.abort();
    };
  }, [owner]);
  const [saved, setSaved] = useState<{ address: string; emailed: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(address: string) {
    if (sending.current) return;
    const controller = new AbortController();
    sending.current = controller;
    const { signal } = controller;
    setBusy(true);
    setError(null);
    capture("capture_submitted", { readable: result.readable });
    try {
      if (owner && draft === null) {
        const current = await confirmedAddress(owner, signal);
        if (signal.aborted) return;
        if (current !== address) {
          setSuggestion(current);
          setSaved(null);
          setError(
            current
              ? "Your sign-in email changed. Check the new address before saving."
              : "We could not confirm your sign-in email. Enter the address you want to use.",
          );
          return;
        }
      }
      const { signature, ...verdict } = result;
      const res = await fetch("/api/capture", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: address, verdict, signature }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      });
      if (signal.aborted) return;
      const cooldown = retryNotice(res);
      if (cooldown) {
        setError(cooldown);
        return;
      }
      const reply = await res.json();
      if (signal.aborted) return;
      const parsed = savedCheck.safeParse(reply);
      if (res.status !== 200 || !parsed.success) {
        if (res.status === 422) setError("Enter an email address, such as you@company.com.");
        else if (res.status === 400 && reply?.error === "unverified_verdict") {
          setError("We could not verify this result. Run the homepage check again.");
        } else {
          setError(
            saved
              ? "We could not confirm the email. Your saved check is still available."
              : "We could not confirm the save. Try again with the same address.",
          );
        }
        return;
      }
      const body = parsed.data;
      if (saved && !body.emailed) {
        setError("The email is still unconfirmed. You can sign in to see your saved check.");
        return;
      }
      setSaved({ address, emailed: body.emailed });
      if (!body.replay) {
        capture("capture_succeeded", { emailed: body.emailed });
        const touch = currentTouch();
        trackGrowth("generate_lead", touch?.invitation_id, channelLabel(touch));
      }
    } catch {
      if (signal.aborted) return;
      setError(
        saved
          ? "We could not confirm the email. Your saved check is still available."
          : "We could not confirm the save. Try again with the same address.",
      );
    } finally {
      sending.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  const errorText = error && (
    <p
      role="alert"
      id="save-error"
      tabIndex={-1}
      ref={revealFeedback}
      className="mt-2 text-sm text-signal"
    >
      {error}
    </p>
  );
  if (saved)
    return (
      <div className="space-y-3">
        <div>
          <h3
            key={String(saved.emailed)}
            tabIndex={-1}
            ref={revealReceipt}
            className="font-mono text-xs uppercase tracking-widest text-muted-foreground"
          >
            Check receipt
          </h3>
          <p role="status" aria-atomic="true" className="mt-1 text-sm text-foreground">
            Check saved for {saved.address}.{" "}
            {saved.emailed
              ? "Our email provider accepted the message. Check your inbox."
              : "We could not confirm the email. Your check is in your history."}
          </p>
        </div>
        {errorText}
        <div className="flex flex-wrap items-center gap-3">
          {suggestion === saved.address ? (
            <Link
              to="/dashboard"
              className="inline-flex min-h-11 items-center text-signal underline"
            >
              View saved checks
            </Link>
          ) : (
            <Button
              onClick={() => onSignIn(saved.address)}
              variant="outline"
              className="min-h-11 h-auto whitespace-normal"
            >
              Sign in to see your checks
            </Button>
          )}
          {!saved.emailed && (
            <button
              className="min-h-11 text-sm underline"
              disabled={busy}
              onClick={() => save(saved.address)}
            >
              {busy ? "Sending…" : "Try email again"}
            </button>
          )}
        </div>
      </div>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(email.trim().toLowerCase());
      }}
    >
      <div className="check-fields" aria-busy={busy}>
        <Input
          required
          type="email"
          autoComplete="email"
          maxLength={254}
          value={email}
          readOnly={busy}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          placeholder="you@company.com"
          aria-label="Your email"
          aria-describedby={error ? "save-error save-purpose" : "save-purpose"}
          className="min-h-11 bg-background"
        />
        <Button
          type="submit"
          disabled={busy}
          variant="outline"
          className="min-h-11 h-auto whitespace-normal"
        >
          {busy ? "Saving…" : "Save and email this check"}
        </Button>
      </div>
      {errorText}
    </form>
  );
}

function Index() {
  // One modal for the whole page. The verdict card and every pricing card open the same one,
  // so there is a single place an anonymous visitor turns into an account.
  const { user, nextCheck } = useAuth();
  const owner = user?.id;
  const [savedSite, setSavedSite] = useState<{
    owner: string;
    reading: ReturnType<typeof fromHistory>;
  } | null>(null);
  const initialDomain = savedSite?.owner === owner ? savedSite?.reading.host : undefined;
  const [intent, setIntent] = useState<{
    owner: string | undefined;
    address: string;
    destination: Destination;
  } | null>(null);
  useEffect(() => {
    setIntent(null);
    if (owner && nextCheck?.current && window.location.hash === "#check") {
      setSavedSite({ owner, reading: fromHistory(nextCheck.current) });
      nextCheck.current = null;
    } else {
      if (nextCheck) nextCheck.current = null;
      setSavedSite((prior) => (prior?.owner === owner ? prior : null));
    }
  }, [owner, nextCheck]);
  const onSignIn = (address = "", next: Destination = "dashboard") => {
    capture("signin_opened");
    setIntent({ owner, address, destination: next });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content">
        {/* THE FINDING, AND THE READER'S OWN VERSION OF IT */}
        {/*
          id="check" is linked from the header and the footer. The previous footer pointed at
          "#thesis", an id that stopped existing when this page was rewritten, so every
          anchor added here carries a target rather than a hope.
        */}
        <section id="check" className="border-b border-hairline">
          <div className="check-intro mx-auto max-w-[820px] px-[min(1.5rem,6.5vw)] py-[clamp(1.5rem,6svh,5rem)] lg:py-[clamp(4rem,10svh,7rem)]">
            <Link
              to="/readability"
              className="font-mono text-xs uppercase tracking-[0.2em] text-signal hover:underline"
            >
              Machine readability index &#8594;
            </Link>
            <h1 className="font-display mt-4 text-[clamp(2.375rem,10.9vw,3.75rem)] leading-[1.05] text-balance text-foreground lg:mt-6">
              See what a crawler can read{" "}
              <span className="mt-1 block italic text-stone lg:mt-3">on your homepage.</span>
            </h1>
            <p className="mt-5 max-w-[38em] leading-normal text-muted-foreground sm:text-lg lg:mt-8">
              A shop can look complete in a browser while a crawler misses the details. Check for
              structured data before scripts run.
            </p>

            <DomainChecker
              key={initialDomain ? "saved" : "visitor"}
              initialDomain={initialDomain}
              earlier={initialDomain ? savedSite?.reading : undefined}
              onSignIn={onSignIn}
            />

            <p className="mt-4 font-mono text-xs text-muted-foreground">
              LegibilityBot respects robots.txt. We save your result only when you ask.
            </p>
            <p className="mt-6 text-muted-foreground">
              The weekly index covers twenty retail and news homepages.{" "}
              <Link to="/readability" className="text-signal underline underline-offset-4">
                View the latest check
              </Link>
              .
            </p>
          </div>
        </section>

        {/* HOW IT WAS MEASURED, INCLUDING THE LIMITS */}
        <section id="method" className="border-b border-hairline bg-surface/40">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-24 lg:grid-cols-[280px_1fr]">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
                §01 · method
              </p>
              <h2 className="font-display mt-3 text-4xl text-balance text-foreground">
                How the reading is judged.
              </h2>
            </div>
            <div className="space-y-6 text-muted-foreground">
              <p>
                We look for a JSON-LD block with a type, such as <code>Organization</code> or{" "}
                <code>Product</code>. If we find none, we check for at least two different Open
                Graph fields with values. A title and an image, for example, tell a crawler how to
                describe a page.
              </p>
              <p>
                An access rule, a short page and a failed connection call for different responses.
                Each result includes the evidence we have.{" "}
                <Link to="/why" className="text-signal underline underline-offset-4">
                  See what each finding means
                </Link>
                .
              </p>

              <div className="rounded-md border border-hairline bg-background p-6">
                <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                  what a match tells you
                </div>
                <p className="mt-3 text-foreground">
                  The product API needs a score of at least 0.7 for a trusted read. A match can
                  still carry the wrong price. Check the offer with the seller before buying.
                </p>
                <MatchContext sample={calibration.archived_sample} />
              </div>

              <p>
                The free check covers one homepage. It cannot establish catalogue coverage or
                predict what an AI assistant will cite.
              </p>
            </div>
          </div>
        </section>

        {/* WHAT TO DO ABOUT IT */}
        <section id="pricing" className="plan-section border-b border-hairline">
          <div className="mx-auto max-w-[1280px] px-6 py-24">
            <div className="mx-auto mb-14 max-w-2xl text-center">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
                §02 · pricing
              </p>
              <h2 className="font-display mt-3 text-5xl text-balance text-foreground">
                Product API plans.
              </h2>
              <p className="mt-4 text-muted-foreground">
                Developers can look up individual products by URL, barcode or name. Each plan
                includes confidence scores by field.
              </p>
            </div>
            <div className="plan-options grid grid-cols-1 gap-6">
              {plansData.plans.map((p) => (
                <PlanCard
                  key={p.id}
                  plan={p}
                  onSignIn={() =>
                    onSignIn("", p.id === "starter" || p.id === "growth" ? p.id : "dashboard")
                  }
                />
              ))}
            </div>
            <div className="mx-auto mt-8 max-w-2xl space-y-3 text-center text-sm text-muted-foreground">
              <p>
                A trusted read counts once, including a cached result. A missed read uses no
                allowance. Paid overages are measured. We contact you before invoicing them.{" "}
                <a href="/docs/rate-limits" className="text-signal underline underline-offset-4">
                  How rate limits work
                </a>
              </p>
              <p>
                Homepage checks are free, with no monthly cap. You can run up to{" "}
                {HOMEPAGE_CHECKS_PER_MINUTE} per minute per IP address.
              </p>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-b border-hairline bg-surface/40">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-24 lg:grid-cols-[280px_1fr]">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
                §03 · questions
              </p>
              <h2 className="font-display mt-3 text-4xl text-foreground">Reasonable objections.</h2>
            </div>
            <div className="divide-y divide-hairline border-y border-hairline">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group py-5">
                  <summary className="flex cursor-pointer items-center justify-between gap-4">
                    <span className="font-display text-xl text-foreground">{q}</span>
                    <Plus
                      aria-hidden
                      className="size-4 shrink-0 text-signal transition-transform group-open:rotate-45"
                    />
                  </summary>
                  <p className="mt-3 text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* THE API, QUIETLY */}
        <section className="border-b border-hairline">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-4 px-6 py-14 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground">
              Read product data over REST or MCP. The response includes the method, observation time
              and extraction cost.
            </p>
            <div className="flex min-w-0 flex-col gap-2 sm:items-end">
              <a
                href="/docs"
                className="inline-flex min-h-11 items-center font-mono text-sm text-signal underline underline-offset-4"
              >
                Read the docs →
              </a>
              {/* A3: builders try it on their own product before anything else is asked. */}
              <Link
                to="/founding-200"
                className="inline-flex min-h-11 items-center font-mono text-sm text-signal underline underline-offset-4"
              >
                Building an agent? Test it on your own product →
              </Link>
            </div>
          </div>
          <div className="mx-auto max-w-[1280px] px-6 pb-14">
            <pre
              role="group"
              aria-label="REST product read command"
              tabIndex={0}
              className="overflow-x-auto rounded-md border border-hairline bg-surface p-5 font-mono text-xs leading-relaxed text-muted-foreground"
            >
              {demoCurl()}
            </pre>
          </div>
        </section>
      </main>

      <SiteFooter />
      {intent && intent.owner === owner && (
        <AuthModal
          destination={intent.destination}
          initialEmail={intent.address}
          open
          onOpenChange={(open) => {
            if (!open) setIntent(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * One pricing card, with an action.
 *
 * The previous cards were non-interactive divs. The pricing section had no way to buy
 * anything: checkout existed only inside the dashboard, which you could only reach by
 * finding the sign-in button in the header first. Someone who read the pricing and decided
 * to pay had nowhere to click.
 *
 * Free routes to sign-in, because the free plan is an account rather than a purchase. Paid
 * plans return to the selected offer for review after sign-in. Whether a plan is actually
 * purchasable is not guessed here: stripe_price_id is set by hand in the live project and
 * has no seed in any migration, so the button is shown and createCheckoutSession reports
 * the truth at click time.
 */
function PlanCard({
  plan,
  onSignIn,
}: {
  plan: (typeof plansData.plans)[number];
  onSignIn: () => void;
}) {
  const { user } = useAuth();
  const checkout = useCheckout();
  const featured = plan.id === "starter";
  const paid = plan.id !== "free";

  async function act() {
    capture("pricing_plan_clicked", { plan: plan.id, signed_in: Boolean(user) });
    if (!user) return onSignIn();
    if (!paid) {
      window.location.href = "/dashboard";
      return;
    }
    const amount = Math.round(Number(plan.price.slice(1)) * 100);
    await checkout.start(plan.id as "starter" | "growth", amount, plan.terms);
  }

  return (
    <div
      data-feedback
      className={`flex flex-col rounded-md border p-[min(1.75rem,6vw)] ${featured ? "border-signal" : "border-hairline"} bg-background`}
    >
      <h3
        className={`font-mono text-sm uppercase tracking-widest ${featured ? "text-signal" : "text-muted-foreground"}`}
      >
        {plan.name}
      </h3>
      <div className="font-display mt-3 text-5xl text-foreground">
        {plan.price}
        <span className="text-base text-muted-foreground">/mo</span>
      </div>
      {/* The generated first two lines are checked against the numeric allowance and
          overage. The remaining marketing lines describe shared features or repeat the rate. */}
      <ul className="mt-6 space-y-2 text-sm text-foreground">
        {[...plan.features.slice(0, 2), planRate(plan.terms)].map((feature) => (
          <li key={feature} className="flex gap-2">
            <ArrowRight aria-hidden className="mt-0.5 size-4 shrink-0 text-signal" />
            {feature}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex-1" />
      <Button
        onClick={act}
        disabled={!!checkout.busy}
        variant={featured ? "default" : "outline"}
        className={`h-auto min-h-11 w-full whitespace-normal py-2 ${featured ? "bg-signal text-background hover:opacity-90" : ""}`}
      >
        {checkout.busy
          ? "Opening checkout…"
          : !user
            ? paid
              ? "Review " + plan.name
              : "Create a free account"
            : paid
              ? `Choose ${plan.name}`
              : "Go to dashboard"}
      </Button>
      {checkout.message}
      {checkout.message && (
        <Link
          className="mt-2 inline-flex min-h-11 items-center text-sm underline"
          to="/dashboard/billing"
        >
          View billing
        </Link>
      )}
    </div>
  );
}
