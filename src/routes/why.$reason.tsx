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
import { APP_ORIGIN } from "@/config/product";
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
                    name: "Homepage findings and product lookups",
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
  const others = REASON_PAGE_ORDER.filter((r) => r !== reason);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content">
        <section className="border-b border-hairline">
          <div className="mx-auto max-w-[820px] px-6 py-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-signal">
              <Link to="/why" className="hover:underline">
                {next.title}
              </Link>{" "}
              · {reason}
            </p>
            <h1 className="font-display mt-6 text-5xl leading-[1.05] text-balance">{page.title}</h1>
            <p className="mt-6 text-lg leading-relaxed text-muted-foreground">{page.summary}</p>
            <p className="mt-6 border-l-2 border-signal pl-5 text-foreground">
              {REASON_COPY[reason]}
            </p>
          </div>
        </section>

        <Block n="01" heading={REASON_SECTIONS.what} paras={page.what} />
        <Block n="02" heading={REASON_SECTIONS.impact} paras={page.impact} surface />

        <section className="border-b border-hairline">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-20 lg:grid-cols-[280px_1fr]">
            <div>
              <p
                aria-hidden="true"
                className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground"
              >
                §03
              </p>
              <h2 className="font-display mt-3 text-4xl text-balance">{REASON_SECTIONS.fix}.</h2>
            </div>
            <div className="space-y-6 text-muted-foreground">
              <p className="text-foreground">{REASON_FIX[reason]}</p>
              <p>{page.owner}</p>
              <div className="rounded-md border border-hairline bg-surface p-6">
                <p className="text-foreground">{next.detail}</p>
                <a
                  href={next.href}
                  className="mt-4 inline-flex min-h-11 items-center rounded-sm bg-signal px-3 py-2 font-mono text-xs text-background hover:opacity-90"
                >
                  {next.label}
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-hairline bg-surface/40">
          <div className="mx-auto max-w-[1280px] px-6 py-16">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
              The other findings
            </p>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {others.map((r) => (
                <Link
                  key={r}
                  to="/why/$reason"
                  params={{ reason: r }}
                  className="block rounded-md border border-hairline bg-background p-4 hover:border-signal"
                >
                  <div className="font-mono text-xs text-signal">{r}</div>
                  <div className="mt-1 text-sm text-foreground">{REASON_PAGES[r].title}</div>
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

function Block({
  n,
  heading,
  paras,
  surface,
}: {
  n: string;
  heading: string;
  paras: string[];
  surface?: boolean;
}) {
  return (
    <section className={`border-b border-hairline${surface ? " bg-surface/40" : ""}`}>
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-20 lg:grid-cols-[280px_1fr]">
        <div>
          <p
            aria-hidden="true"
            className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground"
          >
            §{n}
          </p>
          <h2 className="font-display mt-3 text-4xl text-balance">{heading}.</h2>
        </div>
        <div className="space-y-5 text-muted-foreground">
          {paras.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      </div>
    </section>
  );
}
