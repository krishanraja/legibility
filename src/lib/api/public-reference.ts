// Deliberately narrow. Keep public variant selectors, reject signs of a
// private link, and discard known campaign fields before a worker or cache
// can see them. This cannot establish whether an arbitrary URL is public.
const tracking = /^(?:utm_|mc_)|^(?:fbclid|gclid|msclkid|ref|_ga|_gl|igshid)$/i;
const sensitive =
  /(?:^|[/?#&;=\s])(?:access[-_]?token|refresh[-_]?token|token|session(?:[-_]?id)?|secret|client[-_]?secret|api[-_]?key|password|auth(?:orization)?|signature|sig|x-amz-(?:credential|signature|security-token)|email|customer[-_]?id)\s*[:=]|(?:lgk|plk|sk_live|sk_test|rk_live|rk_test)_|eyJ[\w-]{8,}\.[\w-]+\.|[\p{L}\d._+-]@[\p{L}\d.-]+\.[\p{L}]{2,}/iu;

export function privateReference(value: string): boolean {
  // Query parameters sometimes hold another URL. Avoid unbounded decoding,
  // including ambiguous encoded delimiters in a deeper nested reference.
  for (let i = 0; i < 3; i++) {
    if (sensitive.test(value) || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)) return true;
    if (!/%[0-9a-f]{2}/i.test(value)) return false;
    try {
      value = decodeURIComponent(value);
    } catch {
      return true;
    }
  }
  return true;
}

export function publicReference(page: string) {
  const url = new URL(page);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (tracking.test(key)) url.searchParams.delete(key);
  }
  // Leave the encoding of an untracked query alone. The reader keys
  // observations by URL, including the case and order of variant parameters.
  return url.href;
}

// Normalise public display and comparisons only. A hit can still contain the first
// visitor's original URL and fragment. Keep the actual cache key separate.
export function cleanPage(s: string) {
  const url = new URL(publicReference(s));
  // Removing a parameter reserialises %20 as +. Compare equivalent selectors consistently.
  url.search = url.searchParams.toString();
  return url.href;
}

const privateHost =
  /(^|\.)(?:localhost|local|localdomain|internal|intranet|lan|home\.arpa|corp|private)$/i;
// Reject private or malformed references before a form submits and before
// forwarding any request. DNS and robots policy still apply at fetch time.
export function isPublicPage(s: string): boolean {
  if (s.length > 4096 || !/^https?:\/\/[^\s\\]+$/i.test(s)) return false;
  if (!URL.canParse(s)) return false;
  const u = new URL(s);
  return (
    !u.username &&
    !u.password &&
    !u.port &&
    u.hostname.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/i.test(u.hostname) &&
    !privateHost.test(u.hostname) &&
    !privateReference(u.pathname + u.search)
  );
}

// The storefront reader takes the first SKU and combines prices across
// variants. Its response has no link from a selected option to that SKU.
// Apply this only to reads. An owner must still be able to report the URL.
export const VARIANT_MESSAGE =
  "We can’t verify the selected variant from this link. Try the exact item’s barcode.";

export function hasStorefrontSelection(page: URL) {
  // Call only for validated public pages. Decode path segments independently.
  const parts = page.pathname
    .split("/")
    .map((part) => (/%[0-9a-f]{2}/i.test(part) ? decodeURIComponent(part) : part));
  const handle = parts.findIndex((part, i) => /^products$/i.test(part) && !!parts[i + 1]) + 1;
  if (!handle) return false;
  for (const [key, value] of page.searchParams) {
    if (value && /^(?:variant|option_values)$/i.test(key)) return true;
  }
  return parts.some((part, i) => i > handle && /^variants?$/i.test(part) && !!parts[i + 1]);
}

export function validGtin(s: string): boolean {
  if (!/^(?:\d{8}|\d{12,14})$/.test(s)) return false;
  // GS1 check digit, starting with the check digit itself on the right.
  const sum = [...s].reverse().reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0);
  return sum > 0 && sum % 10 === 0;
}
