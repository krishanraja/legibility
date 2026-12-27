import { CheckChange } from "@/components/CheckChange";
import { fromHistory } from "@/components/check-change";
import { Plus } from "lucide-react";
import { CheckEvidence } from "@/components/CheckEvidence";
import { verdictHeadline } from "@/lib/api/cohort";
import { Link } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Barcode } from "@/components/site/Barcode";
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

/**
 * The homepage check, the method, the plans and the questions.
 *
 * It is at /check while the front page shows our tests of online shops (src/components/shopper).
 * With LEGIBILITY_VISITS set to off, it is the front page again.
 *
 * It is written for somebody who runs a shop's online sales and is not technical, so every
 * sentence has to make sense to a reader who has never heard of structured data or robots.txt.
 * Developers are served in /docs. The plans are for them, and say so in the heading.
 *
 * The primary action is a verdict about the reader's own domain, not a signup and not a
 * demo. That is the whole conversion mechanism: it produces a finding, the finding produces
 * the reaction, and because the tool is the product demonstrating itself, the page cannot
 * overclaim without being caught within seconds.
 *
 * The evaluation copy distinguishes a historical record from current accuracy.
 * The public file and the metrics page both reject non-test or incomplete records.
 */

/** The title and description of this page, wherever it is shown. */
export const HOME_WORDS = {
  title: "Can AI assistants read your homepage? · Legibility",
  description:
    "Check your homepage for free. See whether it gives AI assistants and search engines the basic details they look for, and what to ask your web team to fix.",
};

/**
 * The FAQ, defined once and rendered twice: as the visible list and as the JSON-LD below.
 * A previous version kept two hand-maintained copies that had drifted to six questions
 * versus seven, with two answers differing in substance, under a comment claiming they
 * matched.
 */
const FAQ: [string, string][] = [
  [
    "What do you check?",
    "We open your homepage once, the way an automated visitor does. We look for the basic details that a website can give to AI assistants and search engines, such as the name of the business, a title and a picture. If the page is about one product, we also look for its price and whether it is in stock. Web teams call these details structured data.",
  ],
  [
    "Will an AI assistant recommend my products if I pass?",
    "We cannot promise that. We only check your homepage. Ask your web team whether each product page also gives computers its price and whether it is in stock.",
  ],
  [
    "The check could not finish. Should I change my site?",
    "No. The connection may have failed, or your site may have been slow. Try again first.",
  ],
  [
    "What if my site asks automated visitors to stay out?",
    "Then we stay out. A website can have a small file, called robots.txt, that tells automated visitors where they may go. We read it before we open your homepage. If it asks us to stay out, or we cannot read it, we stop and tell you.",
  ],
  [
    "Can you remove a result about my website?",
    "Yes. Tell us at https://legibility.io/takedown. We aim to reply within 24 hours.",
  ],
  [
    "I am a developer. Can my software use this?",
    "Yes. Your software can ask us about one product at a time. See https://legibility.io/docs.",
  ],
  [
    "I am a developer. How sure are you that you found the right product?",
    "Each answer to a developer has a score between 0 and 1. We only call it a trusted read when the score is 0.7 or higher. The score is about whether it is the right product. It does not promise that the shop still has it in stock or still sells it at that price.",
  ],
];

/**
 * FAQPage structured data. Mirrors the on-page FAQ question for question: answer engines quote
 * this verbatim, so a version that drifts from the page is a version that gets quoted wrongly. An
 * earlier revision claimed an unblocker as a live data source while it was switched off, which is
 * exactly the failure this mirroring prevents.
 */
export const homeFaq = () => [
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
];

const percent = new Intl.NumberFormat("en-GB", {
  style: "percent",
  maximumFractionDigits: 6,
}).format;

// A new evaluation can supersede the restored record without publishing
// per-product counts. Never carry the previous denominator into a later run.
function MatchContext({ sample }: { sample: { products: number; accepted: number } | null }) {
  return (
    <details className="disclosure mt-10 max-w-[60em]">
      <summary>
        How accurate are the product answers?
        <Plus aria-hidden strokeWidth={3} strokeLinecap="square" />
      </summary>
      <p className="mt-2">
        {calibration.restored ? "We restored a test record" : "Our test record"} dated{" "}
        {calibration.recorded_at} {calibration.restored ? "covering" : "covers"} {calibration.n}{" "}
        items.{" "}
        {sample && (
          <>
            Of {sample.products} products, we were confident about {sample.accepted}. We were not
            confident enough about the other {sample.products - sample.accepted}.{" "}
          </>
        )}
        When we were confident, we had the right product {percent(calibration.precision_at_gate)} of
        the time. This was a small test. It does not show how accurate we would be with your
        products today.
      </p>
      {sample && (
        <p className="mt-2">
          The test also included {calibration.n - sample.products} examples that we should have
          turned down. We could still pass an answer with no price. The test did not ask for the
          same brand or currency, and set no highest price.
        </p>
      )}
      <p className="mt-2">
        For statisticians: the Wilson lower bound for precision was{" "}
        {percent(calibration.precision_wilson_low)}. The expected calibration error across all
        scores was {percent(calibration.ece)}. The version tested was{" "}
        <code className="inline-block">{calibration.calibration_version}</code>.
      </p>
    </details>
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

/**
 * The longest address the result card draws as a barcode. A symbol is 11 modules a character
 * plus 55 with its margins, so 60 characters is 715 modules, about the most a wide screen can
 * show with every bar wide enough to scan. The stylesheet hides a shorter one too wherever the
 * card is too narrow for it (.barcode-result). The address and the time are always there as text.
 */
const LONGEST_BARCODE = 60;

function DomainChecker({
  initialDomain,
  earlier,
  onSignIn,
  intro,
  children,
}: {
  initialDomain?: string;
  earlier?: ReturnType<typeof fromHistory>;
  onSignIn: (address?: string) => void;
  intro: React.ReactNode;
  children: React.ReactNode;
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
        setError(
          retryNotice(res, "checks") ?? "We could not check that homepage. Please try again.",
        );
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
        setError("Something went wrong with that result. Please check again.");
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
      setError("We could not finish the check. Please try again.");
      capture("check_failed", { error: "network" });
    } finally {
      setBusy(false);
    }
  }

  // The reason on the left, the form on the right, and the result full width under both.
  // One feedback region holds all three, so focus can move from the form to the result.
  return (
    <div data-feedback className="hero-two">
      {intro}
      <div>
        <div className="check-label">
          <label htmlFor="homepage-domain">Your web address</label>
          <span id="check-terms">Free. You do not need an account.</span>
        </div>
        <div className="check-joined">
          <form onSubmit={submit} aria-busy={busy}>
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
              placeholder="yourshop.co.uk"
              inputMode="url"
              maxLength={253}
              aria-invalid={invalidDomain || undefined}
              aria-errormessage={invalidDomain ? "domain-error" : undefined}
              aria-describedby={
                error && !invalidDomain ? "domain-error check-terms" : "check-terms"
              }
            />
            <SubmitAction
              busy={busy}
              working="Checking…"
              noScript="This check needs JavaScript. Please turn it on and try again. We have not sent your address anywhere."
            >
              Check my homepage
            </SubmitAction>
          </form>
        </div>

        {error && (
          <p
            role="alert"
            id="domain-error"
            tabIndex={invalidDomain ? undefined : -1}
            ref={invalidDomain ? showDomainError : revealFeedback}
            className="mb-3 font-semibold text-destructive"
          >
            {error}
          </p>
        )}
        {children}
      </div>

      {result && (
        <div className="hero-result result-card wrap-anywhere">
          {result.host.length <= LONGEST_BARCODE && (
            <Barcode text={result.host} className="barcode-result" decorative />
          )}
          <div className="result-meta">
            <span>{result.host}</span>
            <span>
              {new Date(result.checked_at).toISOString().slice(0, 16).replace("T", " ")} UTC
            </span>
          </div>

          <h2 aria-describedby="check-guidance" tabIndex={-1} ref={revealVerdict} className="mt-4">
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

          <div className="mt-6 border-t-[3px] border-ink pt-5">
            {result.signature ? (
              <>
                <p id="save-purpose" className="mb-4 max-w-[38em]">
                  We can email you this result and keep a copy, so you can compare it with your next
                  check.
                </p>
                <CaptureEmail key={user?.id ?? "visitor"} result={result} onSignIn={onSignIn} />
              </>
            ) : (
              <p role="status">
                We cannot save or email results at the moment. You can still copy the result above.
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
          setError("We could not save this result. Please run the check again.");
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
        setError("We are still not sure the email was sent. You can sign in to see your result.");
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
      className="mt-3 font-semibold text-destructive"
    >
      {error}
    </p>
  );
  if (saved)
    return (
      <div className="space-y-3">
        <div>
          <h3 key={String(saved.emailed)} tabIndex={-1} ref={revealReceipt}>
            Your result is saved
          </h3>
          <p role="status" aria-atomic="true" className="mt-2">
            We saved this result for {saved.address}.{" "}
            {saved.emailed
              ? "We have also emailed it to you."
              : "We are not sure the email was sent. You can still see the result when you sign in."}
          </p>
        </div>
        {errorText}
        <div className="flex flex-wrap items-center gap-3">
          {suggestion === saved.address ? (
            <Link
              to="/dashboard"
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              See my saved results
            </Link>
          ) : (
            <Button
              onClick={() => onSignIn(saved.address)}
              variant="outline"
              className="h-auto whitespace-normal"
            >
              Sign in to see your saved results
            </Button>
          )}
          {!saved.emailed && (
            <button
              className="min-h-11 font-semibold underline"
              disabled={busy}
              onClick={() => save(saved.address)}
            >
              {busy ? "Sending…" : "Send the email again"}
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
        />
        <Button type="submit" disabled={busy} className="h-auto whitespace-normal">
          {busy ? "Saving…" : "Email me this result"}
        </Button>
      </div>
      {errorText}
    </form>
  );
}

export function HomePage() {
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
        <section id="check">
          {/* The site's own address as a Code 128 barcode. A scanner reads it back. */}
          <Barcode text="legibility.io" letters className="barcode-hero" />
          <div className="check-intro wrap">
            {/* The no-break space keeps the last line from being one word on a phone. */}
            <h1>Can AI assistants read your{"\u00a0"}homepage?</h1>

            <DomainChecker
              key={initialDomain ? "saved" : "visitor"}
              initialDomain={initialDomain}
              earlier={initialDomain ? savedSite?.reading : undefined}
              onSignIn={onSignIn}
              intro={
                <p className="lede">
                  Your homepage can look fine to a person, while AI assistants and search engines
                  miss the basics, such as the name of your business and what the page is about.
                  Check yours here.
                </p>
              }
            >
              <p className="small-print">
                We open your homepage once. We only save the result if you ask us to.
              </p>
              <p className="small-print mt-2">
                Every week we also check the homepages of twenty shops and news sites, always the
                same ones.{" "}
                <Link to="/readability" className="inline-block">
                  See the latest results
                </Link>
              </p>
            </DomainChecker>
          </div>
        </section>

        {/* HOW THE CHECK WORKS, INCLUDING ITS LIMITS */}
        <section id="method" className="band band-ink">
          <div className="wrap split">
            <h2 className="headline-row">How the homepage check works</h2>
            <div className="space-y-5">
              <p>
                Our checker is a computer program. It opens your homepage and reads the words that
                show as soon as the page opens. Some sites add more words a moment later. Our
                checker does not wait for those, because some AI assistants and search tools do not
                wait either. If that is the problem with your homepage, the result says so.
              </p>
              <p>
                It also looks for basic details, such as the name of your business, a title and a
                picture, in a form that computers can read. People do not see these on the page. If
                they are missing or broken, we tell you what to ask your web team.
              </p>
              <p>
                It checks one page only. It does not check your product pages, and it cannot tell
                you whether an AI assistant will recommend you. The check is free, and you can run
                it up to {HOMEPAGE_CHECKS_PER_MINUTE} times a minute.
              </p>
              <p>
                <Link to="/why">What each result means</Link>
              </p>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="band">
          <div className="wrap">
            <h2 className="headline-band">Common questions</h2>
            <div className="faq-list">
              {FAQ.map(([q, a]) => (
                <details key={q}>
                  <summary>
                    <h3>{q}</h3>
                    <Plus aria-hidden strokeWidth={3} strokeLinecap="square" />
                  </summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* FOR DEVELOPERS, FROM HERE DOWN */}
        <section id="pricing" className="band band-gold">
          <div className="wrap">
            <h2 className="headline-band">Prices for developers</h2>
            <p className="lede plan-intro">
              If you run a shop, you do not need any of these. They are for people who write
              software. Your software can ask us for the name, price and stock of a product on
              another website, one product at a time. We call each answer that we are confident
              about a trusted read.
            </p>
            <div className="plan-rows">
              {plansData.plans.map((p) => (
                <PlanRow
                  key={p.id}
                  plan={p}
                  onSignIn={() =>
                    onSignIn("", p.id === "starter" || p.id === "growth" ? p.id : "dashboard")
                  }
                />
              ))}
            </div>
            <div className="small-print max-w-[60em] space-y-3">
              <p>
                If we are not confident that we found the right product, the answer does not count
                towards your plan. If you use more than a paid plan includes, we count the extra
                answers and contact you before we charge you for them.{" "}
                <a href="/docs/rate-limits">How the limits work</a>
              </p>
            </div>
            <MatchContext sample={calibration.archived_sample} />
          </div>
        </section>

        {/* THE API, STATED ONCE */}
        <section className="band band-ink">
          <div className="wrap">
            <h2 className="headline-row">For developers: how your software asks us</h2>
            <p className="api-lede mt-5">
              Read product data over REST or MCP. The response includes the method, observation time
              and extraction cost.
            </p>
            <div className="api-links">
              <a href="/docs">Read the docs</a>
              {/* A3: builders try it on their own product before anything else is asked. */}
              <Link to="/founding-200">Building an agent? Test it on your own product</Link>
            </div>
            <pre
              role="group"
              aria-label="REST product read command"
              tabIndex={0}
              className="api-command"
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
 * One plan as a full-width row, with an action.
 *
 * The first cards were non-interactive divs. The pricing section had no way to buy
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
function PlanRow({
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

  // One block for every thousand trusted reads the plan includes, counted from the plan data.
  const thousands = Math.floor(plan.terms.included / 1000);

  return (
    <div data-feedback className="plan-row">
      <h3>{plan.name}</h3>
      <p className="plan-price">
        {plan.price}
        <small>/mo</small>
      </p>
      {/* The generated first two lines are checked against the numeric allowance and
          overage. The remaining marketing lines describe shared features or repeat the rate. */}
      <ul>
        {[...plan.features.slice(0, 2), planRate(plan.terms)].map((feature) => (
          <li key={feature}>{feature}</li>
        ))}
      </ul>
      <div className="plan-action">
        <Button
          onClick={act}
          disabled={!!checkout.busy}
          variant={featured ? "default" : "outline"}
          size="lg"
          className="h-auto whitespace-normal"
        >
          {checkout.busy
            ? "Opening checkout…"
            : !user
              ? paid
                ? "See " + plan.name
                : "Create a free account"
              : paid
                ? `Choose ${plan.name}`
                : "Go to dashboard"}
        </Button>
        {checkout.message}
        {checkout.message && (
          <Link
            className="mt-2 inline-flex min-h-11 items-center font-semibold underline"
            to="/dashboard/billing"
          >
            View billing
          </Link>
        )}
      </div>
      <div aria-hidden className="plan-blocks">
        {Array.from({ length: thousands }, (_, i) => (
          <i key={i} />
        ))}
      </div>
    </div>
  );
}
