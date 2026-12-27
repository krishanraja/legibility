import {
  HOMEPAGE_REASONS,
  PRODUCT_TOPICS,
  REASON_COPY,
  REASON_FIX,
  type FailureReason,
} from "@/lib/api/readability";
import { APP_ORIGIN } from "@/config/product";
import { WHY_HUB } from "@/content/hubs";

// The page, its Markdown mirror and the full text directory share one guide.
// State what the reader saw before offering a possible explanation.
type ReasonPage = {
  title: string;
  summary: string;
  what: string[];
  impact: string[];
  owner: string;
  /** The exact rule, for whoever looks after the site. The rest of the page must not need it. */
  team: string;
};

export const REASON_PAGES: Record<FailureReason, ReasonPage> = {
  js_shell: {
    title: "We found almost no text on the page",
    summary: "The text may load a moment later, or the page may simply be short.",
    what: [
      "Our checker opened your homepage and got an answer, but there was almost no text in it.",
      "There are two usual reasons. The page may be short, for example a welcome page. Or your site may send an almost empty page first and add the words, products and prices a moment later.",
    ],
    impact: [
      "If the words load later, some AI assistants and search tools will miss them, because they do not wait.",
      "If your page is simply short, nothing is wrong. You do not need to add words for the sake of it.",
    ],
    owner:
      "Ask your web team to compare what the site sends first with what you see in your browser.",
    team: "The check counted fewer than 500 characters of text in the HTML before scripts ran, and found no JSON-LD or Open Graph it could use.",
  },
  no_structured_data: {
    title: "The basic details are missing",
    summary:
      "Your homepage opened, but it is missing the hidden details that AI assistants and search engines look for.",
    what: [
      "A web page can hold a short set of details that people do not see. Search engines and some AI assistants read them to learn the name of the business, what the page is about and which picture to show.",
      "Either those details are not on your homepage, or they are there but broken.",
    ],
    impact: [
      "People can still read your page. But an AI assistant or a search engine has to work out who you are and what you sell from the words alone, and it can get that wrong.",
      "We only checked your homepage. Ask your web team whether your product pages also give computers the price, and whether the product is in stock.",
    ],
    owner:
      "You can copy this message to your web team: “The free check at legibility.io did not find working structured data on our homepage. Search engines and AI assistants use it. Please add it or repair it, as JSON-LD, with the name of our business and our web address. Then run the check again.”",
    team: "The check looks in the initial HTML for a JSON-LD block with a usable @type, or two different Open Graph tags with values. A page that describes one product also needs a usable price and a stock status. Broken JSON, duplicate keys, a missing type, a repeated og:title or an empty og:description do not count. It can miss other formats.",
  },
  blocked: {
    title: "The site did not let us in",
    summary: "Your site turned our checker away, or asked it to prove that it is a person.",
    what: [
      "Many sites have a security service that looks for automated visitors. It may turn them away, or show a page that asks the visitor to prove that they are a person.",
      "Our checker does not try to get past a page like that. It stops and reports what it saw.",
    ],
    impact: [
      "We could not see your page, so we cannot say anything about it. Another automated visitor might be let in.",
      "The site may have done this on purpose. It may also be a short limit that ends after a few minutes.",
    ],
    owner:
      "It is up to you who may visit your site. Your web team or your hosting company can tell you which rule turned us away.",
    team: "Look for LegibilityBot, the address and the status in your server or firewall log. Some challenge pages arrive with HTTP 200, and the check recognises several of them. For HTTP 401, 403 or 429, the weekly results ask a second client to confirm. The free check sees one response only, so it says that it could not finish. HTTP 429 often means a short limit on the number of requests.",
  },
  robots_disallowed: {
    title: "The site’s settings ask us to stay out",
    summary: "Your site has a file that tells automated visitors where they may go.",
    what: [
      "Every site can have a small file called robots.txt. It tells automated visitors, such as search engines and AI assistants, which pages to stay out of.",
      "Our checker reads that file first. Yours asks it not to open this page, so it did not.",
    ],
    impact: [
      "We did not look at your page, so we cannot say anything about it.",
      "Other automated visitors may have different rules in the same file. Some of them do not follow the file at all.",
    ],
    owner:
      "Ask whoever looks after your website whether this is on purpose. The rule may be there for a good reason, such as keeping private pages private.",
    team: "A group for LegibilityBot is used before the group for every bot (*). After a redirect, the check also reads the robots.txt file of the new address. If it cannot read that file, it stops and says that it could not finish.",
  },
  timeout: {
    title: "The page took too long",
    summary: "We waited for your homepage, but it did not arrive in time.",
    what: [
      "We give a homepage about 12 seconds to answer. Yours took longer.",
      "This can happen when a site is busy, or when an address sends visitors on to several others before the page opens.",
    ],
    impact: [
      "One slow answer does not mean that your site is always slow. We cannot say anything about the page itself.",
    ],
    owner:
      "If it happens again, tell your web team or your hosting company the address and the time of the check.",
    team: "The 12 seconds include reading robots.txt and following redirects. The weekly results allow 15 seconds. Look at the redirect chain, the time robots.txt takes and the response time of the origin server.",
  },
  error: {
    title: "We could not finish the check",
    summary: "Something went wrong before we could read the page.",
    what: [
      "The site may have sent an error, the connection may have dropped, or the page may have been too large for our checker.",
    ],
    impact: [
      "This does not mean that anything is wrong with your page. If you had a result before, it still describes what we saw that day.",
    ],
    owner:
      "If it keeps happening, tell your web team the address and the time. You can also email us at founders@legibility.io. Please leave out passwords, private links and customer details.",
    team: "Common causes are an unexpected HTTP status, a robots.txt file that could not be read, and a response over the size or nesting limit. A single HTTP 403 is reported this way too, because one refusal does not show a general rule.",
  },
  not_a_product: {
    title: "We could not find a product",
    summary: "Use the address of one product, with the size or colour already chosen.",
    what: [
      "A shop’s homepage or a category page shows many things. It does not describe one product, so there is no single name or price to give back.",
      "The answer can also be empty because the page did not open. That does not mean that the page has no product.",
    ],
    impact: [
      "Your software should not use a price or a stock status from this page. An empty answer does not count towards your plan.",
    ],
    owner:
      "Try the product’s barcode number, with any zeros at the start. Check that the size and the pack match the shop’s page.",
    team: "The answer holds product: null. Access and verification problems are reported separately, so look at the reason beside it before you conclude that there is no product.",
  },
  low_confidence: {
    title: "We were not sure it was the right product",
    summary: "Compare the answer with the shop’s page before you use it.",
    what: [
      "Every answer has a score between 0 and 1. It says how sure we are that we found the product you asked for.",
      "We only give an answer when the score is 0.7 or higher, unless you ask for a different limit.",
    ],
    impact: [
      "An answer below 0.7 does not count towards your plan. A high score can still come with the wrong size, a missing currency or an old price, so check the date and the details that matter to you.",
    ],
    owner:
      "Try the product’s exact address or its barcode number. If you are still not sure, leave the detail out and ask a person to look.",
    team: "Set min_confidence between 0 and 1 to change the limit for one request. A lower limit can return a weaker match. A trusted read always needs 0.7 or more.",
  },
};

const homepage = {
  title: "Results of the homepage check",
  topics: HOMEPAGE_REASONS,
  label: "Check your homepage",
  href: "/#check",
  detail: "The check is free. You do not need an account.",
} as const;

const product = {
  title: "Results of a product lookup, for developers",
  topics: PRODUCT_TOPICS,
  label: "See how to look up a product",
  href: "/docs/api/read-product",
  detail:
    "Your software needs a free account to look up products. The guide shows an example question and answer.",
} as const;

export const REASON_GROUPS = [homepage, product] as const;
export const REASON_PAGE_ORDER: FailureReason[] = REASON_GROUPS.flatMap<FailureReason>(
  (group) => group.topics,
);

export function nextCheck(reason: FailureReason) {
  return PRODUCT_TOPICS.some((topic) => topic === reason) ? product : homepage;
}

export const REASON_SECTIONS = {
  what: "What happened",
  impact: "What it means",
  fix: "What to do next",
  team: "Details for your web team",
};

export const WHY_MIRROR_PATH = "/why.md";
export const reasonUrl = (reason: FailureReason) => `${APP_ORIGIN}/why/${reason}`;
export const reasonMirrorUrl = (reason: FailureReason) => `${reasonUrl(reason)}.md`;

export function guideListing(reason: FailureReason): string {
  const page = REASON_PAGES[reason];
  return `- [${page.title}](${reasonUrl(reason)}): ${page.summary} Markdown: ${reasonMirrorUrl(reason)}`;
}

export function reasonMarkdown(reason: FailureReason): string {
  const page = REASON_PAGES[reason];
  const next = nextCheck(reason);
  return (
    [
      `# ${page.title}`,
      page.summary,
      REASON_COPY[reason],
      `## ${REASON_SECTIONS.what}`,
      ...page.what,
      `## ${REASON_SECTIONS.impact}`,
      ...page.impact,
      `## ${REASON_SECTIONS.fix}`,
      REASON_FIX[reason],
      page.owner,
      next.detail,
      `[${next.label}](${APP_ORIGIN}${next.href})`,
      `## ${REASON_SECTIONS.team}`,
      page.team,
      `In our data this result is called \`${reason}\`.`,
    ].join("\n\n") + "\n"
  );
}

export function whyIndexMarkdown(): string {
  const out = [`# ${WHY_HUB.heading}`, WHY_HUB.intro, WHY_HUB.scope];
  for (const group of REASON_GROUPS) {
    out.push(`## ${group.title}`);
    for (const reason of group.topics)
      out.push(
        `### [${REASON_PAGES[reason].title}](${reasonMirrorUrl(reason)})`,
        REASON_COPY[reason],
      );
    out.push(group.detail, `[${group.label}](${APP_ORIGIN}${group.href})`);
  }
  return out.join("\n\n") + "\n";
}
