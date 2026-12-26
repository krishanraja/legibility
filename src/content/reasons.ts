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
};

export const REASON_PAGES: Record<FailureReason, ReasonPage> = {
  js_shell: {
    title: "The response contained very little text",
    summary: "Compare the page source with what you see in the browser before asking for a change.",
    what: [
      "The checker received a nonempty HTML response. It counted fewer than 500 characters of text before scripts ran and found no usable markup by its rules.",
      "A short welcome page can fit that description. A shop can also send a small HTML shell and load the names and prices later. The character count alone cannot tell those cases apart.",
    ],
    impact: [
      "A reader that skips scripts may miss details that appear later. Check whether a visitor needs those details on this particular page.",
      "For example, if the source contains the shop name but the page is simply brief, adding filler would serve no purpose.",
    ],
    owner:
      "Ask the web developer to compare the first response with the rendered page at the same address.",
  },
  no_structured_data: {
    title: "The markup didn’t pass this check",
    summary: "See which fields the checker could use before adding a second copy of your data.",
    what: [
      "The checker looks in the initial HTML for a JSON-LD block with a usable @type or two distinct Open Graph fields with values. A page that describes one product also needs a usable price and a stock status. It can miss other formats.",
      "A block can be present but invalid. Check for malformed JSON, duplicate keys or a missing type. Two copies of og:title count as one field. An empty og:description adds nothing.",
    ],
    impact: [
      "A page can still describe the shop clearly to a person. A machine looking for named fields may have to infer their meaning from the text.",
      "A homepage that passes this check still needs a separate test for any specific product or offer.",
    ],
    owner:
      "Ask the person who maintains the page template to inspect the initial HTML and correct one representative page first.",
  },
  blocked: {
    title: "A restriction interrupted the read",
    summary: "Use the time of the attempt to distinguish an access rule from a temporary limit.",
    what: [
      "A browser challenge can arrive with HTTP 200. The checker recognises some of these pages and stops before treating the challenge as site content.",
      "For HTTP 401, 403 or 429, the weekly index looks for a second client to confirm the refusal. If it cannot, the finding is inconclusive. The free homepage check sees only one such response and leaves it inconclusive too.",
    ],
    impact: [
      "The checker cannot judge what was behind the restriction. A different crawler might have different access.",
      "Look for the requested path, LegibilityBot and the status in your server logs. A 429 can mean a temporary request limit. Wait before trying again.",
    ],
    owner:
      "The site owner decides who should have access. A hosting or security administrator can explain the rule that applied.",
  },
  robots_disallowed: {
    title: "The site asked LegibilityBot to stop",
    summary: "Check whether the rule covers the path you intended to restrict.",
    what: [
      "LegibilityBot checks the rules before fetching the page. A redirect can lead to another site or path with its own rules. An earlier page may already have been requested when the crawler stops.",
      "Check the rules for the destination. A matching group for LegibilityBot takes precedence over the wildcard group. If the policy cannot be verified, the homepage check is inconclusive.",
    ],
    impact: [
      "The protected page stays unread. This tells you nothing about the page content or the rules another crawler follows.",
      "The public index can show that a rule prevented a scheduled check. Running the free check does not add your site to that list.",
    ],
    owner:
      "The person responsible for crawler policy can confirm whether the rule is intentional. Keep private paths protected.",
  },
  timeout: {
    title: "The check ran out of time",
    summary:
      "Record the attempted address and time, then look for a matching request in your server logs.",
    what: [
      "The homepage check allows 12 seconds for the fetch, including the policy check and permitted redirects. A response can start in time and still take too long to finish.",
      "The scheduled index uses a separate 15-second fetch limit. A confirmation of an HTTP refusal can take additional time.",
    ],
    impact: [
      "One slow response leaves the result unknown. It cannot establish that the server is always slow or that other crawlers timed out.",
    ],
    owner:
      "If a retry also times out, ask the hosting team to check the redirect chain, the policy request and the response time at the origin.",
  },
  error: {
    title: "The check was inconclusive",
    summary: "Wait for a complete read before changing the page.",
    what: [
      "The site might have returned an unexpected HTTP status, the policy check might have failed or the response might have exceeded a size or nesting limit.",
      "A single 403 is an example. It cannot establish a general rule about who the site allows to read the page.",
    ],
    impact: [
      "This result cannot establish whether a reader could find the facts you publish. A previous check still describes only its original observation.",
    ],
    owner:
      "If the problem persists, give support the public address, UTC time and status. Leave out customer details, credentials and private links.",
  },
  not_a_product: {
    title: "The lookup couldn’t identify an item",
    summary:
      "Start with a link to one specific product and keep the selected option in the address.",
    what: [
      "A shop homepage or a category page can describe a business or a range of products without offering one item. The homepage check can find valid markup there.",
      "A product lookup can return product: null for several reasons. That response alone cannot establish that the page lacks a product. An access or verification error needs separate investigation.",
    ],
    impact: [
      "Without an identified item, an agent cannot safely attach this page’s price or availability to the requested product. An individual null result uses no trusted read.",
    ],
    owner:
      "A developer can retry with a known GTIN barcode, keeping leading zeroes. Check the variant and pack size against the seller’s listing.",
  },
  low_confidence: {
    title: "How to assess a weak match",
    summary: "Inspect the candidate and its source before deciding whether to use any field.",
    what: [
      "Product lookups use 0.7 as the default return threshold. A developer can set min_confidence between 0 and 1. Lowering it may return a weaker candidate. The threshold for a trusted read stays at 0.7.",
      "The homepage check measures markup. It cannot score how well a particular kettle, colour or capacity matches a request.",
    ],
    impact: [
      "A score below 0.7 uses no individual trusted read. Even a high score can accompany a wrong variant, a missing currency or an expired price. Check when the source was observed and compare each critical field with the current offer.",
    ],
    owner:
      "Ask the integration team to try the exact product URL or barcode. If the answer is still uncertain, leave the field unknown and request human review.",
  },
};

const homepage = {
  title: "Homepage checks",
  topics: HOMEPAGE_REASONS,
  label: "Check a homepage",
  href: "/#check",
  detail: "Enter a public domain to check the initial HTML. You don’t need an account.",
} as const;

const product = {
  title: "Product lookups",
  topics: PRODUCT_TOPICS,
  label: "See how to check one product",
  href: "/docs/api/read-product",
  detail: "Review a sample request and response. Running a product lookup requires API access.",
} as const;

export const REASON_GROUPS = [homepage, product] as const;
export const REASON_PAGE_ORDER: FailureReason[] = REASON_GROUPS.flatMap<FailureReason>(
  (group) => group.topics,
);

export function nextCheck(reason: FailureReason) {
  return PRODUCT_TOPICS.some((topic) => topic === reason) ? product : homepage;
}

export const REASON_SECTIONS = {
  what: "What the reader saw",
  impact: "What it means",
  fix: "What to do next",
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
