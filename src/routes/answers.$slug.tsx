import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Blocks, Inline } from "@/components/answers/Prose";
import {
  ANSWERS_FEED_PATH,
  ANSWERS_PATH,
  answerMirrorUrl,
  answerUrl,
  inlineToText,
} from "@/lib/answers";
import { ANSWERS_OG_IMAGE, breadcrumbLd, pageMeta } from "@/lib/seo";
import { APP_ORIGIN } from "@/config/product";
import { curly } from "@/lib/curly";

/**
 * One answer page per file in src/content/answers.
 *
 * Reachable at a stable URL, server-rendered, listed in the sitemap, the feed and llms.txt,
 * and deliberately not linked from the header, footer or marketing pages. The HTML is the same
 * for every visitor: no user-agent checks, no hidden text. The direct answer is the first
 * thing on the page and the first thing in the structured data.
 */

export const Route = createFileRoute("/answers/$slug")({
  loader: async ({ params }) => {
    const { ANSWERS_BY_SLUG } = await import("@/content/answers");
    const answer = ANSWERS_BY_SLUG.get(params.slug);
    // These URLs are indexed, so an unknown slug must say it is a 404 rather than render blank.
    if (!answer) throw notFound();
    const related = answer.related.flatMap((slug) => {
      const other = ANSWERS_BY_SLUG.get(slug);
      return other ? [{ slug, title: other.title }] : [];
    });
    return { answer, related };
  },
  head: ({ loaderData }) => {
    const a = loaderData?.answer;
    if (!a) return {};
    const url = answerUrl(a.slug);
    const answerText = inlineToText(a.answer);
    return {
      meta: [
        ...pageMeta({
          title: `${a.title} · Legibility`,
          description: a.description,
          path: `${ANSWERS_PATH}/${a.slug}`,
          type: "article",
          image: ANSWERS_OG_IMAGE,
          publishedTime: a.published,
          modifiedTime: a.updated,
          section: "Answers",
        }),
        { name: "keywords", content: a.tags.join(", ") },
      ],
      links: [
        {
          rel: "alternate",
          type: "application/rss+xml",
          title: "Legibility answers",
          href: `${APP_ORIGIN}${ANSWERS_FEED_PATH}`,
        },
        { rel: "alternate", type: "text/markdown", href: answerMirrorUrl(a.slug) },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Article",
                "@id": `${url}#article`,
                headline: a.title,
                description: a.description,
                abstract: answerText,
                url,
                mainEntityOfPage: url,
                datePublished: a.published,
                dateModified: a.updated,
                inLanguage: "en-GB",
                keywords: a.tags.join(", "),
                image: ANSWERS_OG_IMAGE.url,
                author: { "@id": `${APP_ORIGIN}/#org` },
                publisher: { "@id": `${APP_ORIGIN}/#org` },
                isPartOf: { "@id": `${APP_ORIGIN}/#website` },
              },
              {
                "@type": "FAQPage",
                "@id": `${url}#faq`,
                mainEntity: [
                  {
                    "@type": "Question",
                    name: a.title,
                    acceptedAnswer: { "@type": "Answer", text: answerText },
                  },
                  ...a.faq.map((f) => ({
                    "@type": "Question",
                    name: inlineToText(f.q),
                    acceptedAnswer: { "@type": "Answer", text: inlineToText(f.a) },
                  })),
                ],
              },
              breadcrumbLd([
                { name: "Legibility", path: "/" },
                { name: "Answers", path: ANSWERS_PATH },
                { name: a.title, path: `${ANSWERS_PATH}/${a.slug}` },
              ]),
            ],
          }),
        },
      ],
    };
  },
  component: AnswerPage,
});

function AnswerPage() {
  const { answer: a, related } = Route.useLoaderData();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content">
        <article className="wrap band">
          <nav aria-label="Breadcrumb" className="small-print [&_a]:py-3 [&_a]:underline">
            <Link to="/">Legibility</Link> / <Link to="/answers">Answers</Link>
          </nav>

          <h1 className="mt-6 max-w-[18em]">{curly(a.title)}</h1>

          <p className="small-print mt-5 text-muted-foreground">
            By Legibility · Published <time dateTime={a.published}>{a.published}</time>
            {a.updated !== a.published ? (
              <>
                {" "}
                · Updated <time dateTime={a.updated}>{a.updated}</time>
              </>
            ) : null}
          </p>

          <div className="max-w-[43.5rem]">
            <section aria-label="Short answer" className="band-gold mt-9 p-6">
              <p className="label-line">Short answer</p>
              <p className="lede mt-2">
                <Inline text={a.answer} />
              </p>
            </section>

            <div>
              <Blocks blocks={a.body} />
            </div>

            {a.faq.length ? (
              <section aria-labelledby="faq" className="band-rule mt-14 pt-10">
                <h2 id="faq">FAQ</h2>
                <dl className="mt-6 space-y-6">
                  {a.faq.map((f) => (
                    <div key={f.q}>
                      <dt className="font-bold">
                        <Inline text={f.q} />
                      </dt>
                      <dd className="mt-2">
                        <Inline text={f.a} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {related.length ? (
              <section aria-labelledby="related" className="band-rule mt-14 pt-10">
                <h2 id="related">Related answers</h2>
                <ul className="mt-5 space-y-3">
                  {related.map((r) => (
                    <li key={r.slug}>
                      <Link to="/answers/$slug" params={{ slug: r.slug }}>
                        {curly(r.title)}
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="small-print mt-6">
                  <Link to="/answers">All answers</Link> · <a href={ANSWERS_FEED_PATH}>RSS feed</a>
                </p>
              </section>
            ) : null}
          </div>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
