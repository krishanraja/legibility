import { withIssue } from "./markup-evidence";
import { initialMarkup } from "./initial-markup";

/**
 * The readability verdict: can a machine read this page, and if not, why not.
 *
 * This module is deliberately pure. It is shared by the scheduled cohort sweep
 * (scripts/sweep.ts) and by the public domain checker (src/routes/api/check.ts), because
 * the number published on the front page and the verdict shown to a visitor about their
 * own site must come from one implementation. Two implementations would drift, and the
 * first time they disagreed in public the index would be finished.
 *
 * Everything that touches the network lives in the callers. What is here is judgement, and
 * judgement is what gets tested.
 */

// Only these findings can come from the homepage checker or weekly index.
// Product guidance has two more topics. Keep both URLs and older database
// vocabulary, without treating them as possible homepage observations.
export const HOMEPAGE_REASONS = [
  "js_shell",
  "no_structured_data",
  "blocked",
  "robots_disallowed",
  "timeout",
  "error",
] as const;
export const PRODUCT_TOPICS = ["not_a_product", "low_confidence"] as const;
export const FAILURE_REASONS = [...HOMEPAGE_REASONS, ...PRODUCT_TOPICS] as const;
export type HomepageReason = (typeof HOMEPAGE_REASONS)[number];
export type FailureReason = (typeof FAILURE_REASONS)[number];

export const CHECK_DEPTH_LIMIT = "The page was too deeply nested to check in full.";

export type Verdict = {
  readable: boolean;
  reason: HomepageReason | null;
  method: string;
  detail: string;
};

/** Plain-English gloss for each reason, shown to a human looking at their own domain. */
/**
 * What happened, for somebody who is not technical. These words are on the result, in the email, in
 * the guide and in the weekly results. The exact technical finding travels beside them as `detail`.
 */
export const REASON_COPY: Record<FailureReason, string> = {
  blocked:
    "The site turned our checker away, or asked it to prove that it is a person. We could not see the page.",
  js_shell:
    "Our checker opened the page and found almost no text. The text may load a moment later, and some AI assistants and search tools would miss it. Or the page may simply be short, which is fine.",
  no_structured_data:
    "Our checker opened the page but did not find the basic details that a website can give to AI assistants and search engines, such as the name of the business, a title and a picture.",
  not_a_product:
    "The address may lead to a page that does not show one product, such as a homepage or a category page.",
  low_confidence:
    "We found a possible match, but we were not confident that it was the right product.",
  timeout:
    "We waited, but the page did not open in time. One slow answer does not mean that the site is always slow.",
  robots_disallowed:
    "The site has a file, called robots.txt, that tells automated visitors where they may go. It asks our checker not to open this page, so we did not open it.",
  error:
    "Something went wrong before we could read the page. This does not mean that anything is wrong with the page.",
};

/** What to do about it. A term only a web team would know is given as something to pass on to them. */
export const REASON_FIX: Record<FailureReason, string> = {
  blocked:
    "If your site turns automated visitors away on purpose, you do not need to change anything. If not, ask your web team to look for LegibilityBot in the firewall log at the time shown.",
  js_shell:
    "Ask your web team to look at the page with scripts turned off. If your main details are missing, ask them to include those details in the first response. Then check again.",
  no_structured_data:
    "Ask your web team to add these details to the page. They will know them as structured data. The name of the business and its web address are enough to start with. A title and a picture can come later. Then check again.",
  not_a_product:
    "If this is a product page, ask your web team to mark it up as a product and give its name. If it is not, leave the page as it is.",
  low_confidence:
    "Compare the name, currency and price with what the shop’s page shows. Make sure they all describe the same size or version.",
  timeout:
    "Try again in a few minutes. If it happens again, ask your web team how long the site takes to send the page.",
  robots_disallowed:
    "If this is on purpose, you do not need to change anything. If not, ask your web team to look at the rules for LegibilityBot in your site’s robots.txt file.",
  error: "Try the check again before you change anything on your site.",
};

/** The lines of a robots.txt file without their comments. */
export const robotsLines = (body: string) =>
  body.split(/\r\n?|\n/).map((raw) => {
    const comment = raw.indexOf("#");
    return (comment === -1 ? raw : raw.slice(0, comment)).trim();
  });

// A policy with a broken agent record or with rules before any group
// cannot establish permission. In particular, never let whitespace matching
// consume the next line's directive as the value of an empty record.
export function usableRobots(body: string): boolean {
  if (body.includes("\0")) return false;
  let agent = false;
  let sitemap = false;
  let content = false;
  for (const line of robotsLines(body)) {
    if (!line) continue;
    if (line.startsWith("<") || /^user-agent[ \t]*:[ \t]*$/i.test(line)) return false;
    content = true;
    if (/^user-agent[ \t]*:[ \t]*\S/i.test(line)) agent = true;
    if (/^sitemap[ \t]*:[ \t]*\S/i.test(line)) sitemap = true;
    if (!agent && /^(?:disallow|allow)[ \t]*:/i.test(line)) return false;
  }
  return !content || agent || sitemap;
}

/**
 * Minimal robots.txt evaluation for a given user agent.
 *
 * Groups are NOT additive: the most specific matching group wins outright and the "*" group
 * is then ignored entirely. This repo shipped that backwards once in its own robots.txt,
 * letting every named AI crawler into /dashboard, so it is written out explicitly here
 * rather than approximated with a regex.
 *
 * Non-group records (Sitemap, Host) may appear anywhere and do NOT close a group, per
 * RFC 9309. Only a User-agent line after a rule starts a new one. Reading it the other way
 * would silently drop every rule after a Sitemap line, which fails open.
 *
 * Callers must handle transport failures before parsing a policy. An empty file has no restrictions.
 */
export function isAllowedByRobots(robotsTxt: string, path: string, ua: string): boolean {
  return settles(rulesFor(robotsTxt, ua), path)?.allow ?? true;
}

export interface RobotsRule {
  allow: boolean;
  /** The path as the site wrote it, which may hold "*" and end in "$". */
  pattern: string;
  /** The same path, escaped the one way every path is compared in. */
  compared: string;
  /** How much of a path it names. The longest rule that matches wins. */
  specificity: number;
}

/**
 * A "User-agent" line may carry a version, such as "ExampleBot/1.0". Only the name counts, as
 * RFC 9309 has it. A name followed by "*" is read as the name alone.
 */
const agentIn = (value: string) =>
  value.startsWith("*") ? "*" : value.split(/[/*\s]/)[0]!.toLowerCase();

/** The rules that apply to this visitor, read once however many paths are then asked about. */
export function rulesFor(robotsTxt: string, ua: string): RobotsRule[] {
  const groups: { agents: string[]; rules: [boolean, string][] }[] = [];
  let current: { agents: string[]; rules: [boolean, string][] } | null = null;
  let lastWasAgent = false;

  for (const line of robotsLines(robotsTxt)) {
    if (!line) continue;
    const i = line.indexOf(":");
    if (i === -1) continue;
    const field = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();

    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(agentIn(value));
      lastWasAgent = true;
    } else if (field === "allow" || field === "disallow") {
      if (current && value) current.rules.push([field === "allow", value]);
      lastWasAgent = false;
    }
  }

  const token = ua.split("/")[0].toLowerCase();
  const named = groups.filter((g) => g.agents.includes(token));
  const applicable = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  return applicable.flatMap((group) =>
    group.rules.map(([allow, pattern]) => {
      const compared = robotsPath(pattern);
      return { allow, pattern, compared, specificity: compared.replace(/[*$]/g, "").length };
    }),
  );
}

/** The rule that settles whether a path may be opened, or null when none covers it. */
export function settles(rules: readonly RobotsRule[], path: string): RobotsRule | null {
  const candidate = robotsPath(path);
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    // Only a longer rule, or one as long that lets the visitor in, can change the answer.
    const longer = best ? rule.specificity - best.specificity : 1;
    if (longer < 0 || (longer === 0 && !rule.allow)) continue;
    if (matchesPath(candidate, rule.compared)) best = rule;
  }
  return best;
}

// RFC 9309: compare escaped non-ASCII bytes and decode only unreserved
// octets. A literal %2F in a path is distinct from a path separator.
function robotsPath(path: string) {
  return path.replace(/%[a-f0-9]{2}|[^\x21-\x7e]/giu, (part) => {
    if (part[0] !== "%") return encodeURIComponent(part);
    const ch = String.fromCharCode(parseInt(part.slice(1), 16));
    return /^[a-z0-9._~-]$/i.test(ch) ? ch : part.toUpperCase();
  });
}

// Match literal segments in order. Treating untrusted * patterns as a
// regular expression could make checking a policy unbounded.
function matchesPath(path: string, pattern: string) {
  const anchored = pattern.endsWith("$");
  const pieces = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  const first = pieces.shift()!;
  if (!path.startsWith(first)) return false;
  if (!pieces.length) return !anchored || first === path;
  const last = anchored ? pieces.pop()! : "";
  let offset = first.length;
  for (const piece of pieces) {
    const found = path.indexOf(piece, offset);
    if (found < 0) return false;
    offset = found + piece.length;
  }
  return path.length >= offset + last.length && path.endsWith(last);
}

/**
 * Decide what a fetched page means.
 *
 * `refusalConfirmed` exists because a refusal is an accusation against a named company and
 * one client's word is not enough. Measured during development: a plain node fetch got 403
 * from nytimes.com and theguardian.com while curl got 200 and 302 from the same container
 * seconds apart. The difference was the HTTP client, not the sites. When a second
 * independent request path does not reproduce the refusal, the honest verdict is `error`,
 * not a softer failure: we do not know, and an index that cannot tell must say so rather
 * than pick the more interesting option.
 *
 * Order matters. A refusal is checked before anything about the body, because a 403 body is
 * often a well-formed challenge page that would otherwise classify as "no structured data"
 * and understate how deliberate the refusal was.
 */
export function classify(status: number, html: string, refusalConfirmed = true): Verdict {
  if (status === 403 || status === 401 || status === 429) {
    if (!refusalConfirmed) {
      return {
        readable: false,
        reason: "error",
        method: "none",
        detail: `HTTP ${status} on one request. Inconclusive. We could not confirm a block.`,
      };
    }
    return { readable: false, reason: "blocked", method: "none", detail: `HTTP ${status}` };
  }
  // A site that asks for money before it answers. We never pay to read a page.
  if (status === 402) {
    return {
      readable: false,
      reason: "error",
      method: "none",
      detail: "HTTP 402: payment required. We did not pay.",
    };
  }
  if (status !== 200) {
    return { readable: false, reason: "error", method: "none", detail: `HTTP ${status}` };
  }

  // Challenge interstitials return 200 with a body that is not the site.
  const markup = initialMarkup(html);
  if (!markup)
    return { readable: false, reason: "error", method: "none", detail: CHECK_DEPTH_LIMIT };
  const { jsonLd, blocks, issue, ogTags, challenge, textLength, product } = markup;
  if (challenge) {
    return {
      readable: false,
      reason: "blocked",
      method: "none",
      detail: "200 with a challenge interstitial",
    };
  }

  // Markup that describes a product without a price or a stock status is not a pass,
  // however much other markup sits beside it.
  if (product) {
    return { readable: false, reason: "no_structured_data", method: "none", detail: product };
  }

  if (jsonLd > 0) {
    return {
      readable: true,
      reason: null,
      method: "jsonld",
      detail: withIssue(`${jsonLd} JSON-LD block${jsonLd === 1 ? "" : "s"}`, issue),
    };
  }
  if (ogTags >= 2) {
    return {
      readable: true,
      reason: null,
      method: "opengraph",
      detail: withIssue(`${ogTags} og: tags`, issue),
    };
  }

  if (issue) {
    return {
      readable: false,
      reason: "no_structured_data",
      method: "none",
      detail: blocks > 1 ? `None of the ${blocks} JSON-LD blocks passed. ${issue}` : issue,
    };
  }

  // This cut-off is a visible heuristic. A short page can be intentionally sparse.
  if (html.length > 0 && textLength < 500) {
    return {
      readable: false,
      reason: "js_shell",
      method: "none",
      detail: `${textLength} characters of text before scripts run (fewer than 500)`,
    };
  }
  return {
    readable: false,
    reason: "no_structured_data",
    method: "none",
    detail: `No JSON-LD, ${ogTags} og: tag${ogTags === 1 ? "" : "s"}`,
  };
}

/**
 * Normalise arbitrary user input into a hostname we are willing to fetch.
 *
 * This is the front door of a public, unauthenticated endpoint that makes an outbound
 * request on the caller's behalf, which is the classic SSRF shape. Everything that is not
 * a public http(s) host on a normal port is refused, and the refusal is by allowlist
 * (scheme, port) plus explicit denial of private space, rather than by pattern-matching
 * things that look suspicious.
 *
 * Returns the canonical https origin to fetch, or an error string explaining the refusal.
 */
export function normaliseDomainInput(
  raw: string,
): { url: string; host: string } | { error: string } {
  const example = "Please enter a web address, such as yourshop.co.uk.";
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return { error: "Please enter your web address." };
  if (trimmed.length > 253) return { error: example };

  // Any explicit scheme is parsed and judged as written. Only a bare host gets https://
  // prepended. Doing it the other way round (prepend unless it starts with http) meant
  // "file:///etc/passwd" became "https://file:///etc/passwd", which throws and was reported
  // as a generic domain error while the scheme check below sat permanently unreachable. The
  // coverage ratchet flagged the dead branch, and the dead branch was the symptom.
  // The negative lookahead separates a scheme from a port. Without it "example.com:8080"
  // reads as the scheme "example.com:" and is refused for the wrong reason, hiding the
  // port rule behind a scheme error.
  const hasScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/.test(trimmed);

  let parsed: URL;
  try {
    parsed = new URL(hasScheme ? trimmed : `https://${trimmed}`);
  } catch {
    return { error: example };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { error: "Please enter a web address that starts with http or https." };
  }
  // Credentials in the URL would let a caller aim us at an internal host that only
  // authenticates by userinfo.
  if (parsed.username || parsed.password) return { error: example };

  // Default ports only. An arbitrary port turns this into a port scanner.
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    return { error: "Please leave out the number after the colon." };
  }

  const host = parsed.hostname;

  // Must look like a real public name.
  if (!host.includes(".") || host.endsWith(".")) return { error: example };
  if (host.split(".").some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))
    return { error: example };

  // Private and special-use space, denied explicitly. An IP literal is never a customer's
  // marketing site, so all of them are refused rather than only the private ranges.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    return { error: "Please enter a web address with a name, such as yourshop.co.uk." };
  }
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localdomain")
  ) {
    return { error: "We can only check websites that are open to the public." };
  }

  return { url: `https://${host}/`, host };
}
