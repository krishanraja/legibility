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
export const REASON_COPY: Record<FailureReason, string> = {
  blocked:
    "The request met an access restriction or a browser challenge. We could not inspect the page.",
  js_shell:
    "The initial HTML contained very little text. JavaScript may add content later, or the page may simply be short.",
  no_structured_data:
    "We could not find a typed JSON-LD block or two distinct Open Graph fields with values.",
  not_a_product: "We could not identify a product on this page.",
  low_confidence: "The result fell below the 0.7 threshold for a trusted product read.",
  timeout: "The page did not answer in time.",
  robots_disallowed:
    "The site’s robots.txt rules asked LegibilityBot to skip this page. We stopped there.",
  error: "We could not complete the check. This result says nothing about the page’s markup.",
};

export const REASON_FIX: Record<FailureReason, string> = {
  blocked:
    "If access is restricted on purpose, leave it as it is. Otherwise, check your firewall logs for LegibilityBot at the time shown.",
  js_shell:
    "View the page source with scripts off. If the facts are missing, ask your developer to include them in the first HTML response. Then check again.",
  no_structured_data:
    "Check the page source. Add or repair the JSON-LD for the organisation or page it describes. Include the name and URL, then check again. Product details belong on each product page.",
  not_a_product:
    "If this is a product page, give the item a name and a Product type in the page’s JSON-LD. Otherwise, leave the page as it is.",
  low_confidence:
    "Check the item name, currency and price against the visible offer. Make sure all three refer to the same variant.",
  timeout:
    "Try again in a few minutes. If it happens again, check how long the server takes to send the page.",
  robots_disallowed:
    "Keep the rule if it was intentional. Otherwise, review the rules for LegibilityBot and the requested path with your site owner.",
  error: "Try the check again before changing your site.",
};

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
  const groups: { agents: string[]; rules: [string, string][] }[] = [];
  let current: { agents: string[]; rules: [string, string][] } | null = null;
  let lastWasAgent = false;

  for (const raw of robotsTxt.split(/\r\n?|\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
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
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (field === "allow" || field === "disallow") {
      if (current) current.rules.push([field, value]);
      lastWasAgent = false;
    }
  }

  const token = ua.split("/")[0].toLowerCase();
  const named = groups.filter((g) => g.agents.includes(token));
  const applicable = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  const candidate = robotsPath(path);
  let best: { allow: boolean; len: number } | null = null;
  for (const group of applicable) {
    for (const [field, raw] of group.rules) {
      if (!raw) continue;
      const pattern = robotsPath(raw);
      if (!matchesPath(candidate, pattern)) continue;
      const specificity = pattern.replace(/[*$]/g, "").length;
      if (!best || specificity > best.len || (specificity === best.len && field === "allow")) {
        best = { allow: field === "allow", len: specificity };
      }
    }
  }
  return best ? best.allow : true;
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
  const example = "Enter a public domain, such as yourbrand.com.";
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return { error: "Enter a domain." };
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
    return { error: "Only http and https are supported." };
  }
  // Credentials in the URL would let a caller aim us at an internal host that only
  // authenticates by userinfo.
  if (parsed.username || parsed.password) return { error: example };

  // Default ports only. An arbitrary port turns this into a port scanner.
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    return { error: "Only the default ports are supported." };
  }

  const host = parsed.hostname;

  // Must look like a real public name.
  if (!host.includes(".") || host.endsWith(".")) return { error: example };
  if (host.split(".").some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))
    return { error: example };

  // Private and special-use space, denied explicitly. An IP literal is never a customer's
  // marketing site, so all of them are refused rather than only the private ranges.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    return { error: "Enter a domain name, not an IP address." };
  }
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localdomain")
  ) {
    return { error: "That host is not reachable from the public internet." };
  }

  return { url: `https://${host}/`, host };
}
