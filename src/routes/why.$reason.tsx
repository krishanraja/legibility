import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import {
  FAILURE_REASONS,
  REASON_COPY,
  REASON_FIX,
  type FailureReason,
} from "@/lib/api/readability";
import {
  REASON_PAGES,
  REASON_PAGE_ORDER,
  REASON_SECTIONS,
  nextCheck,
  reasonMirrorUrl,
} from "@/content/reasons";
import { WHY_HUB } from "@/content/hubs";
import { APP_ORIGIN } from "@/config/product";
import { buttonVariants } from "@/components/ui/button";
import { pageMeta } from "@/lib/seo";

function isReason(s: string): s is FailureReason {
  return (FAILURE_REASONS as readonly string[]).includes(s);
}

export const Route = createFileRoute("/why/$reason")({
  loader: ({ params }) => {
    // An unknown slug is a 404, not a blank page that renders the word "undefined". These
    // URLs are indexed, so a wrong one must say it is wrong.
    if (!isReason(params.reason)) throw notFound();
    return { reason: params.reason };
  },
  head: ({ params }) => {
    if (!isReason(params.reason)) return {};
    const page = REASON_PAGES[params.reason];
    const url = `${APP_ORIGIN}/why/${params.reason}`;
    return {
      meta: pageMeta({
        title: `${page.title} · Legibility`,
        description: page.summary,
        path: `/why/${params.reason}`,
        type: "article",
      }),
      links: [{ rel: "alternate", type: "text/markdown", href: reasonMirrorUrl(params.reason) }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "TechArticle",
                articleSection: nextCheck(params.reason).title,
                "@id": `${url}#article`,
                headline: page.title,
                description: page.summary,
                url,
                about: params.reason,
                isPartOf: { "@id": `${APP_ORIGIN}/#website` },
                publisher: { "@id": `${APP_ORIGIN}/#org` },
              },
              {
                "@type": "BreadcrumbList",
                itemListElement: [
                  { "@type": "ListItem", position: 1, name: "Legibility", item: APP_ORIGIN },
                  {
                    "@type": "ListItem",
                    position: 2,
                    name: WHY_HUB.heading,
                    item: `${APP_ORIGIN}/why`,
                  },
                  { "@type": "ListItem", position: 3, name: page.title, item: url },
                ],
              },
            ],
          }),
        },
      ],
    };
  },
  component: ReasonPage,
});

function ReasonPage() {
  const { reason } = Route.useLoaderData();
  const page = REASON_PAGES[reason];
  const next = nextCheck(reason);
  const others = next.topics.filter((r) => r !== reason);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content">
        <section className="band">
          <div className="wrap">
            <h1 className="max-w-[16em]">{page.title}</h1>
            <p className="label-line mt-5">
              <Link to="/why">{next.title}</Link>
            </p>
            <p className="lede mt-6 max-w-[38em]">{page.summary}</p>
            <p className="mt-6 max-w-[38em] font-bold">{REASON_COPY[reason]}</p>
          </div>
        </section>

        <Block heading={REASON_SECTIONS.what} paras={page.what} />
        <Block heading={REASON_SECTIONS.impact} paras={page.impact} />

        <section className="band band-gold">
          <div className="wrap grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <h2>{REASON_SECTIONS.fix}</h2>
            <div className="max-w-[38em] space-y-5">
              <p className="font-bold">{REASON_FIX[reason]}</p>
              <p>{page.owner}</p>
              <div className="border-t-[3px] border-ink pt-5">
                <p>{next.detail}</p>
                <a href={next.href} className={buttonVariants({ size: "lg", className: "mt-5" })}>
                  {next.label}
                </a>
              </div>
            </div>
          </div>
        </section>

        <Block heading={REASON_SECTIONS.team} paras={[page.team]} code={reason} />

        <section className="band band-rule">
          <div className="wrap">
            <h2>Other results</h2>
            <div className="rows mt-6 grid grid-cols-1 gap-x-11 sm:grid-cols-2 lg:grid-cols-3">
              {others.map((r) => (
                <Link key={r} to="/why/$reason" params={{ reason: r }} className="block">
                  <div className="font-semibold underline">{REASON_PAGES[r].title}</div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function Block({ heading, paras, code }: { heading: string; paras: string[]; code?: string }) {
  return (
    <section className="band band-rule">
      <div className="wrap grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <h2>{heading}</h2>
        <div className="max-w-[38em] space-y-5">
          {paras.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {code && (
            <p>
              In our data this result is called <code>{code}</code>.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
