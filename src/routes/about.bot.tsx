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
        <section className="band">
          <div className="wrap">
            <h1 className="max-w-[16em]">You found this in your access log.</h1>
            <p className="label-line mt-5">Crawler identity</p>
            <p className="mt-6 lede max-w-[38em]">
              You may see a request when someone uses the{" "}
              <Link to="/" className="font-semibold underline">
                free homepage check
              </Link>
              , when we update our{" "}
              <Link to="/readability" className="font-semibold underline">
                weekly index
              </Link>{" "}
              or when the product API checks access to a page. A request for robots.txt does not
              mean we read the page.
            </p>

            <pre
              role="group"
              aria-label="Crawler user agent"
              tabIndex={0}
              className="command mt-8 code-block"
            >
              {`User-Agent: ${BOT_UA}`}
            </pre>
          </div>
        </section>

        <section className="band band-rule">
          <div className="wrap grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div>
              <h2>What it does.</h2>
            </div>
            <dl className="rows">
              {BEHAVIOUR.map(([term, detail]) => (
                <div key={term} className="py-5">
                  <dt className="font-bold">{term}</dt>
                  <dd className="mt-1">{detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="band band-rule">
          <div className="wrap grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div>
              <h2>If you would rather it did not.</h2>
            </div>
            <div className="max-w-[38em] space-y-5">
              <p>To ask LegibilityBot to skip your site, add this group to your robots.txt.</p>
              <pre
                role="group"
                aria-label="Robots exclusion example"
                tabIndex={0}
                className="code-block"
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
                <Link to="/takedown" className="font-semibold underline">
                  file a takedown
                </Link>
                . We aim to respond within 24 hours. Each request goes to a person for review.
              </p>
            </div>
          </div>
        </section>

        <section className="band band-rule">
          <div className="wrap grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div>
              <h2>What a finding means.</h2>
            </div>
            <div className="max-w-[38em] space-y-5">
              <p>
                For a homepage we look for typed JSON-LD or at least two distinct Open Graph fields
                with values. A homepage that describes one product also needs a usable price and a
                stock status. That tells us what markup we found, without establishing whether a
                price or stock level is current. The first six findings below apply to homepage
                checks. The last two describe individual product lookups.
              </p>
              <dl className="rows">
                {FAILURE_REASONS.map((reason) => (
                  <div
                    key={reason}
                    className="grid grid-cols-1 gap-x-6 gap-y-1 py-4 sm:grid-cols-[200px_1fr] sm:items-baseline"
                  >
                    <dt>
                      <Link
                        to="/why/$reason"
                        params={{ reason }}
                        className="font-semibold underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
                      >
                        <code className="text-base">{reason}</code>
                      </Link>
                    </dt>
                    <dd className="text-base">{REASON_COPY[reason]}</dd>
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
