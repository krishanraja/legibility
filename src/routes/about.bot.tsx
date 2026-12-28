import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { BOT_UA, BOT_TOKEN } from "@/config/product";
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
      title: "Why LegibilityBot visited your site · Legibility",
      description:
        "What our computer program looks at when it visits a website, when it stops, and how to ask it to stay away.",
      path: "/about/bot",
    }),
  }),
  component: AboutBot,
});

/** What the bot does and does not do, stated as pairs so neither side can quietly drop. */
const BEHAVIOUR: [string, string][] = [
  [
    "It reads your settings first",
    "Before it opens a page it reads your site’s robots.txt file. That file tells automated visitors where they may go. If the file asks our program to stay out, it stays out. If your site has no such file, our program carries on. If the file is there but cannot be read, it stops.",
  ],
  [
    "It opens very few pages",
    "The basket check opens only your robots.txt file. The homepage check and our weekly results open one page, your homepage. The shop test opens one product page and checks whether an AI assistant could find the price, the buy button and the basket. When a developer’s software asks us about a product, it opens the pages about that product and no others.",
  ],
  [
    "It says who it is",
    "It always gives its own name, LegibilityBot. If your site asks it to prove that it is a person, it stops.",
  ],
  ["It never signs in or buys", "It does not sign in, fill in your forms, place an order or pay."],
  [
    "What we keep",
    "For our weekly results, our shop tests and product lookups, we keep the web address of the page, the time and what we found. We do not save a free homepage check unless the person who ran it asks us to. Then we keep that result and their email address. We do not save a basket check.",
  ],
];

function AboutBot() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content">
        <section className="band">
          <div className="wrap">
            <h1 className="max-w-[16em]">Why did LegibilityBot visit your site?</h1>
            <p className="label-line mt-5">Our visits to your site</p>
            <p className="mt-6 lede max-w-[38em]">
              LegibilityBot is our computer program. It visits a site when somebody uses the{" "}
              <a href="/#check" className="font-semibold underline">
                free homepage check
              </a>{" "}
              or our free basket check, when we make our{" "}
              <Link to="/readability" className="font-semibold underline">
                weekly results
              </Link>
              , when we test whether an AI assistant could buy from a shop, or when a developer’s
              software asks us about a product on your site.
            </p>
            <p className="mt-4 max-w-[38em]">
              Your web team will see it in the site’s visitor log under this name:
            </p>

            <pre
              role="group"
              aria-label="The name in your log"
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
              <h2>What it does</h2>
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
              <h2>How to keep it away</h2>
            </div>
            <div className="max-w-[38em] space-y-5">
              <p>
                Ask your web team to add these two lines to your site’s robots.txt file. Our program
                will then stay out of the whole site. The lines are only about our program. They do
                not change anything for Google, ChatGPT or anybody else.
              </p>
              <pre
                role="group"
                aria-label="Lines for your robots.txt file"
                tabIndex={0}
                className="code-block"
              >
                {`User-agent: ${BOT_TOKEN}\nDisallow: /`}
              </pre>
              <p>
                We choose which sites go into our weekly results and our shop tests, and we publish
                those. If your site is one of them and asks us to stay out, the result says so.
                Running the free homepage check never adds your site to them.
              </p>
              <p>
                Do you think a published result is wrong, or do you want us to remove it?{" "}
                <Link to="/takedown" className="font-semibold underline">
                  Tell us here
                </Link>
                . A person reads every request. We aim to reply within 24 hours.
              </p>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
