import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { REASON_COPY } from "@/lib/api/readability";
import { REASON_PAGES, REASON_PAGE_ORDER, REASON_GROUPS } from "@/content/reasons";
import { APP_ORIGIN } from "@/config/product";
import { buttonVariants } from "@/components/ui/button";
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
        <section className="band">
          <div className="wrap">
            <h1 className="max-w-[16em]">{WHY_HUB.heading}</h1>
            <p className="label-line mt-5">{WHY_HUB.eyebrow}</p>
            <p className="lede mt-6 max-w-[38em]">{WHY_HUB.intro}</p>
            <p className="lede mt-4 max-w-[38em]">{WHY_HUB.scope}</p>
          </div>
        </section>

        <section className="band band-rule">
          <div className="wrap">
            {REASON_GROUPS.map(({ title, topics, detail, label, href }) => (
              <div className="mt-16 first:mt-0" key={title}>
                <h2>{title}</h2>
                <div className="rows mt-6">
                  {topics.map((r) => (
                    <Link
                      key={r}
                      to="/why/$reason"
                      params={{ reason: r }}
                      className="group grid grid-cols-1 gap-x-6 gap-y-2 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]"
                    >
                      <code className="text-base">{r}</code>
                      <div>
                        <div className="font-display text-[1.375rem] leading-[1.18] text-balance underline decoration-2 min-[701px]:text-[1.625rem]">
                          {REASON_PAGES[r].title}
                        </div>
                        <p className="mt-2 max-w-[46em] text-base">{REASON_COPY[r]}</p>
                      </div>
                    </Link>
                  ))}
                </div>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                  <p className="small-print max-w-[46em]">{detail}</p>
                  <a href={href} className={buttonVariants()}>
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
