import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { BuySealed } from "@/components/sealed/BuySealed";
import { KeptDays } from "@/components/sealed/KeptDays";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SubmitAction } from "@/components/SubmitAction";
import { Input } from "@/components/ui/input";
import type { SaleAnswer } from "@/lib/api/sale-answer";
import { lookUp, lookupOpen } from "@/lib/api/sealed.functions";
import { revealFeedback } from "@/lib/reveal-feedback";
import { pageMeta } from "@/lib/seo";

// Not in the sitemap or the menu, and "not found", until Krish opens it (LEGIBILITY_LOOKUP=on).
export const Route = createFileRoute("/lookup")({
  loader: async () => {
    if (!(await lookupOpen())) throw notFound();
  },
  head: () => ({
    meta: [
      ...pageMeta({
        title: "What did this page say before? · Legibility",
        description: "Look up the price a product page showed on each day we read it. Free.",
        path: "/lookup",
      }),
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Lookup,
});

function Lookup() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<SaleAnswer | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = event.currentTarget.elements.namedItem("lookup-url");
    if (busy || !(field instanceof HTMLInputElement)) return;
    const typed = field.value.trim();
    setBusy(true);
    setError(null);
    setAnswer(null);
    try {
      const got = await lookUp({
        data: { url: /^https?:\/\//i.test(typed) ? typed : `https://${typed}` },
      });
      if (got.ok) setAnswer(got.answer);
      else setError(got.message);
    } catch {
      setError("We could not look just now. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" data-feedback className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="font-display text-5xl text-balance">What did this page say before?</h1>
        <p className="mt-4 text-muted-foreground">
          We read public product pages once a day and keep the price and the sale words. Looking is
          free.
        </p>
        <form className="mt-8 space-y-2" onSubmit={submit} noValidate>
          <label className="block text-sm font-medium" htmlFor="lookup-url">
            Product page address
          </label>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Input
              id="lookup-url"
              type="url"
              inputMode="url"
              autoComplete="off"
              maxLength={4096}
              readOnly={busy}
              aria-invalid={!!error || undefined}
              aria-describedby={error ? "lookup-error" : undefined}
              className="min-h-11 bg-surface"
            />
            <SubmitAction
              busy={busy}
              working="Looking…"
              noScript="Turn on JavaScript to look a page up."
            >
              Look it up
            </SubmitAction>
          </div>
          {error && (
            <p id="lookup-error" role="alert" className="text-sm text-signal">
              {error}
            </p>
          )}
        </form>
        {answer && (
          <div className="mt-12">
            <h2
              className="font-display text-3xl text-balance outline-none"
              tabIndex={-1}
              ref={revealFeedback}
            >
              {answer.days_held
                ? `We hold ${answer.days_held} ${answer.days_held === 1 ? "day" : "days"} of this page`
                : "We hold no days of this page yet"}
            </h2>
            <p className="mt-3 text-muted-foreground">
              {answer.days_held
                ? answer.answer.replace(/^We hold [^.]+\. /, "")
                : "We have noted that you asked. If this shop lets us read its pages, we start with the next reading."}
            </p>
            {answer.days_held > 0 && (
              <>
                <KeptDays days={answer.days} />
                <p className="mt-4 text-sm text-muted-foreground">{answer.limits}</p>
                <BuySealed url={answer.page} days={answer.days} />
              </>
            )}
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
