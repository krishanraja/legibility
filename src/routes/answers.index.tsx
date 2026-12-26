import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Inline } from "@/components/answers/Prose";
import { ANSWERS_FEED_PATH, ANSWERS_MIRROR_PATH, ANSWERS_PATH, answerUrl } from "@/lib/answers";
import { ANSWERS_OG_IMAGE, absoluteUrl, breadcrumbLd, pageMeta } from "@/lib/seo";
import { APP_ORIGIN } from "@/config/product";
import { curly } from "@/lib/curly";
import { ANSWERS_HUB } from "@/content/hubs";

/**
 * The answer hub index: every post, newest first.
 *
 * Not linked from the site chrome on purpose. It is a reference shelf for people and agents who
 * arrive from a search, an assistant, the sitemap, the feed or llms.txt, not a marketing
 * surface. It is still an ordinary public page: same HTML for everyone, server-rendered.
 */

const TITLE = "Answers · Legibility";
const DESCRIPTION = ANSWERS_HUB.description;

export const Route = createFileRoute("/answers/")({
  loader: async () => {
    const { ANSWERS } = await import("@/content/answers");
    return ANSWERS.map(({ slug, title, answer, updated, tags }) => ({
      slug,
      title,
      answer,
      updated,
      tags,
    }));
  },
  head: ({ loaderData }) => ({
    meta: pageMeta({
      title: TITLE,
      description: DESCRIPTION,
      path: ANSWERS_PATH,
      image: ANSWERS_OG_IMAGE,
    }),
    links: [
      {
        rel: "alternate",
        type: "application/rss+xml",
        title: "Legibility answers",
        href: `${APP_ORIGIN}${ANSWERS_FEED_PATH}`,
      },
      { rel: "alternate", type: "text/markdown", href: `${APP_ORIGIN}${ANSWERS_MIRROR_PATH}` },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              "@id": `${absoluteUrl(ANSWERS_PATH)}#page`,
              name: "Legibility answers",
              description: DESCRIPTION,
              url: absoluteUrl(ANSWERS_PATH),
              isPartOf: { "@id": `${APP_ORIGIN}/#website` },
              publisher: { "@id": `${APP_ORIGIN}/#org` },
              mainEntity: {
                "@type": "ItemList",
                itemListElement: (loaderData ?? []).map((a, i) => ({
                  "@type": "ListItem",
                  position: i + 1,
                  url: answerUrl(a.slug),
                  name: a.title,
                })),
              },
            },
            breadcrumbLd([
              { name: "Legibility", path: "/" },
              { name: "Answers", path: ANSWERS_PATH },
            ]),
          ],
        }),
      },
    ],
  }),
  component: AnswersIndex,
});

function AnswersIndex() {
  const articles = Route.useLoaderData();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content">
        <section className="band">
          <div className="wrap">
            <h1 className="max-w-[16em]">{ANSWERS_HUB.heading}</h1>
            <p className="label-line mt-5">{ANSWERS_HUB.eyebrow}</p>
            <p className="lede mt-6 max-w-[38em]">{DESCRIPTION}</p>
            <p className="small-print mt-4">
              <a href={ANSWERS_FEED_PATH}>RSS feed</a> · <a href="/llms.txt">llms.txt</a>
            </p>
          </div>
        </section>

        <section className="pb-16">
          <ol className="wrap">
            {articles.map((a) => (
              <li key={a.slug} className="band-rule py-9">
                {/* A title is a link, so it keeps its underline. Looser lines keep the rule of
                    one line clear of the letters on the next. */}
                <h2 className="max-w-[24em] leading-[1.18]">
                  <Link
                    to="/answers/$slug"
                    params={{ slug: a.slug }}
                    className="underline decoration-[3px] underline-offset-[0.12em]"
                  >
                    {curly(a.title)}
                  </Link>
                </h2>
                <p className="mt-4 max-w-[38em]">
                  <Inline text={a.answer} />
                </p>
                <p className="small-print mt-3 text-muted-foreground">
                  Updated <time dateTime={a.updated}>{a.updated}</time> · {a.tags.join(", ")}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
