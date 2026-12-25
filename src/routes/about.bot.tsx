import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { BOT_UA, BOT_TOKEN } from "@/config/product";
import { REASON_COPY, FAILURE_REASONS } from "@/lib/api/readability";
import { pageMeta } from "@/lib/seo";

/**
 * The page LegibilityBot's user agent points at.
 *
 * Every request this product makes carries "+https://legibility.io/about/bot" in its user
 * agent, which is the convention for a crawler saying who it is. That URL was a 404, so a
 * site owner who looked up what had just hit them found nothing. For a product whose whole
 * claim is that it is a referee, the crawler being unidentifiable is not a small gap.
 *
 * It is written for the person reading their access log, so it answers their questions in
 * the order they will ask them: who is this, what did it take, how do I stop it. The block
 * instructions are real and are honoured, and they are given before the request to keep
 * access rather than after it, because a page that asks for an exception first is the kind
 * of page that gets the whole user agent banned.
 */

export const Route = createFileRoute("/about/bot")({
  head: () => ({
    meta: pageMeta({
      title: "LegibilityBot · Legibility",
      description:
        "How LegibilityBot checks a homepage, when it stops and how to request a review.",
      path: "/about/bot",
    }),
  }),
  component: AboutBot,
});

/** What the bot does and does not do, stated as pairs so neither side can quietly drop. */
const BEHAVIOUR: [string, string][] = [
  [
    "A homepage check",
    "The checker requests robots.txt first. It follows permitted redirects and checks the destination rules. It does not browse links in the page.",
  ],
  [
    "HTML before scripts run",
    "The checker looks for structured data in the HTML the server sends. It does not run JavaScript.",
  ],
  [
    "When the check stops",
    "A rule that forbids the page stops the check. If we cannot verify the rules, the result is inconclusive. One failed request is not enough to say that you blocked access.",
  ],
  ["No sign-in", "The checker does not submit forms or sign in to your site."],
  [
    "What a saved check contains",
    "We record the domain, time, finding and supporting details. If someone asks to save a free check, we link it to the email address they provide.",
  ],
];

function AboutBot() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content">
        <section className="border-b border-hairline">
          <div className="mx-auto max-w-[820px] px-6 py-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-signal">
              Crawler identity
            </p>
            <h1 className="font-display mt-6 text-5xl leading-[1.05] text-balance">
              You found this in your access log.
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-muted-foreground">
              You may see a request when someone uses the{" "}
              <Link to="/" className="text-signal underline underline-offset-4">
                free homepage check
              </Link>
              , when we update our{" "}
              <Link to="/readability" className="text-signal underline underline-offset-4">
                weekly index
              </Link>{" "}
              or when the product API checks access to a page. A request for robots.txt does not
              mean we read the page.
            </p>

            <pre
              role="group"
              aria-label="Crawler user agent"
              tabIndex={0}
              className="mt-8 overflow-x-auto rounded-md border border-hairline bg-surface p-5 font-mono text-xs leading-relaxed text-muted-foreground"
            >
              {`User-Agent: ${BOT_UA}`}
            </pre>
          </div>
        </section>

        <section className="border-b border-hairline bg-surface/40">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-20 lg:grid-cols-[280px_1fr]">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
                §01 · behaviour
              </p>
              <h2 className="font-display mt-3 text-4xl text-balance">What it does.</h2>
            </div>
            <dl className="divide-y divide-hairline border-y border-hairline">
              {BEHAVIOUR.map(([term, detail]) => (
                <div key={term} className="py-5">
                  <dt className="font-display text-xl text-foreground">{term}</dt>
                  <dd className="mt-2 text-muted-foreground">{detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-b border-hairline">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-20 lg:grid-cols-[280px_1fr]">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
                §02 · how to block it
              </p>
              <h2 className="font-display mt-3 text-4xl text-balance">
                If you would rather it did not.
              </h2>
            </div>
            <div className="space-y-6 text-muted-foreground">
              <p>To ask LegibilityBot to skip your site, add this group to your robots.txt.</p>
              <pre
                role="group"
                aria-label="Robots exclusion example"
                tabIndex={0}
                className="overflow-x-auto rounded-md border border-hairline bg-surface p-5 font-mono text-xs leading-relaxed"
              >
                {`User-agent: ${BOT_TOKEN}\nDisallow: /`}
              </pre>
              <p>
                The checker and the weekly index honour this rule before requesting a page. The
                index can report that robots.txt prevented a check. A free check alone does not add
                your site to the index.
              </p>
              <p>
                To ask us to review a published finding or cached product data,{" "}
                <Link to="/takedown" className="text-signal underline underline-offset-4">
                  file a takedown
                </Link>
                . We aim to respond within 24 hours. Each request goes to a person for review.
              </p>
            </div>
          </div>
        </section>

        <section className="border-b border-hairline bg-surface/40">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-20 lg:grid-cols-[280px_1fr]">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
                §03 · what it records
              </p>
              <h2 className="font-display mt-3 text-4xl text-balance">What a finding means.</h2>
            </div>
            <div className="space-y-6 text-muted-foreground">
              <p>
                For a homepage we look for typed JSON-LD or at least two distinct Open Graph fields
                with values. A homepage that describes one product also needs a usable price and a
                stock status. That tells us what markup we found, without establishing whether a
                price or stock level is current. The first six findings below apply to homepage
                checks. The last two describe individual product lookups.
              </p>
              <dl className="divide-y divide-hairline border-y border-hairline">
                {FAILURE_REASONS.map((reason) => (
                  <div
                    key={reason}
                    className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-[200px_1fr]"
                  >
                    <dt className="font-mono text-xs uppercase tracking-widest text-signal">
                      <Link
                        to="/why/$reason"
                        params={{ reason }}
                        className="inline-flex min-h-6 items-center underline underline-offset-4"
                      >
                        {reason}
                      </Link>
                    </dt>
                    <dd className="text-sm">{REASON_COPY[reason]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
