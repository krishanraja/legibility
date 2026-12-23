import { APP_ORIGIN } from "@/config/product";
import { ANSWER_SOURCES, ANSWERS, ANSWERS_BY_SLUG } from "@/content/answers";
import { ANSWERS_HUB } from "@/content/hubs";
import { reasonMarkdown, reasonUrl, whyIndexMarkdown } from "@/content/reasons";
import { FAILURE_REASONS, type FailureReason } from "@/lib/api/readability";
import { answerMarkdown, answersIndexMarkdown, answerUrl } from "@/lib/answers";

/**
 * Markdown copies of the answer and failure-reason pages.
 *
 *   /answers.md            the answer hub
 *   /answers/<slug>.md     one answer: its own source file, title as the heading
 *   /why.md                the failure-reason hub
 *   /why/<reason>.md       one reason page
 *
 * Every copy is built from the same strings the HTML page renders, in the same order, and is
 * served to everyone alike: no user-agent check, nothing shown only to a machine. Each points
 * back at its HTML page with a canonical Link header, is linked from that page with
 * rel="alternate", is listed in llms.txt, and is deliberately left out of sitemap.xml.
 */

export type Mirror = { markdown: string; canonical: string };

function isReason(s: string): s is FailureReason {
  return (FAILURE_REASONS as readonly string[]).includes(s);
}

/** The Markdown copy for a path, or null when the path has none. */
export function markdownMirror(pathname: string): Mirror | null {
  if (pathname === "/answers.md") {
    return {
      markdown: answersIndexMarkdown(ANSWERS, ANSWERS_HUB),
      canonical: `${APP_ORIGIN}/answers`,
    };
  }
  if (pathname === "/why.md") {
    return { markdown: whyIndexMarkdown(), canonical: `${APP_ORIGIN}/why` };
  }
  const answer = pathname.match(/^\/answers\/([a-z0-9-]+)\.md$/);
  if (answer) {
    const a = ANSWERS_BY_SLUG.get(answer[1]);
    if (!a) return null;
    return {
      markdown: answerMarkdown(a.title, ANSWER_SOURCES[a.slug]),
      canonical: answerUrl(a.slug),
    };
  }
  const reason = pathname.match(/^\/why\/([a-z_]+)\.md$/);
  if (reason && isReason(reason[1])) {
    return { markdown: reasonMarkdown(reason[1]), canonical: reasonUrl(reason[1]) };
  }
  return null;
}

/** A text/markdown response for a GET or HEAD of a mirror path, or null to fall through. */
export function markdownMirrorResponse(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const pathname = new URL(request.url).pathname;
  if (!pathname.endsWith(".md")) return null;
  const mirror = markdownMirror(pathname);
  if (!mirror) return null;
  return new Response(request.method === "HEAD" ? null : mirror.markdown, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=3600",
      link: `<${mirror.canonical}>; rel="canonical"`,
    },
  });
}
