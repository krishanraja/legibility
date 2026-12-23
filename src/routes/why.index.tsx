import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { REASON_COPY } from "@/lib/api/readability";
import { REASON_PAGES, REASON_PAGE_ORDER, REASON_GROUPS } from "@/content/reasons";
import { APP_ORIGIN } from "@/config/product";
import { pageMeta } from "@/lib/seo";
import { WHY_HUB } from "@/content/hubs";
import { WHY_MIRROR_PATH } from "@/content/reasons";

const SUMMARY =
  "Learn when to check access, repair page markup or retry a homepage check. For individual products, review identity and confidence separately.";

export const Route = createFileRoute("/why/")({
  head: () => ({
    meta: pageMeta({
      title: "Homepage findings and product lookups · Legibility",
      description: SUMMARY,
      path: "/why",
    }),
    links: [{ rel: "alternate", type: "text/markdown", href: `${APP_ORIGIN}${WHY_MIRROR_PATH}` }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              "@id": `${APP_ORIGIN}/why#page`,
              name: "Homepage findings and product lookups",
              description: SUMMARY,
              url: `${APP_ORIGIN}/why`,
              isPartOf: { "@id": `${APP_ORIGIN}/#website` },
              hasPart: REASON_PAGE_ORDER.map((r) => ({
                "@type": "TechArticle",
                "@id": `${APP_ORIGIN}/why/${r}#article`,
                headline: REASON_PAGES[r].title,
                description: REASON_PAGES[r].summary,
                url: `${APP_ORIGIN}/why/${r}`,
              })),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Legibility", item: APP_ORIGIN },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "Homepage findings and product lookups",
                  item: `${APP_ORIGIN}/why`,
                },
              ],
            },
          ],
        }),
      },
    ],
  }),
  component: WhyIndex,
});

function WhyIndex() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content">
        <section className="border-b border-hairline">
          <div className="mx-auto max-w-[820px] px-6 py-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-signal">
              {WHY_HUB.eyebrow}
            </p>
            <h1 className="font-display mt-6 text-5xl leading-[1.05] text-balance">
              {WHY_HUB.heading}
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-muted-foreground">{WHY_HUB.intro}</p>
            <p className="mt-4 text-lg leading-relaxed text-foreground">{WHY_HUB.scope}</p>
          </div>
        </section>

        <section className="border-b border-hairline bg-surface/40">
          <div className="mx-auto max-w-[1280px] px-6 py-20">
            {REASON_GROUPS.map(({ title, topics, detail, label, href }) => (
              <div className="mt-14 first:mt-0" key={title}>
                <h2 className="font-display text-4xl text-balance">{title}</h2>
                <div className="mt-6 divide-y divide-hairline border-y border-hairline">
                  {topics.map((r) => (
                    <Link
                      key={r}
                      to="/why/$reason"
                      params={{ reason: r }}
                      className="group grid grid-cols-1 gap-3 py-6 sm:grid-cols-[200px_1fr]"
                    >
                      <div className="font-mono text-xs uppercase tracking-widest text-signal">
                        {r}
                      </div>
                      <div>
                        <div className="font-display text-2xl text-foreground group-hover:underline">
                          {REASON_PAGES[r].title}
                        </div>
                        <p className="mt-1 text-muted-foreground">{REASON_COPY[r]}</p>
                      </div>
                    </Link>
                  ))}
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="max-w-prose text-sm text-muted-foreground">{detail}</p>
                  <a
                    href={href}
                    className="inline-flex min-h-11 items-center rounded-sm bg-signal px-4 py-2 font-mono text-xs text-background hover:opacity-90"
                  >
                    {label}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
