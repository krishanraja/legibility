// One source of truth for every public-facing URL, path, and demo input (PLAN F0.6).
// legibility.io is live (DNS delegated to Vercel + SSL issued); this is the canonical public
// origin. The former hosts onplinth.io, plinth-tan.vercel.app and plinth.sh are dead.

export const APP_ORIGIN = "https://legibility.io";
export const API_BASE = `${APP_ORIGIN}/api/v1`;
export const MCP_URL = `${APP_ORIGIN}/api/mcp`;

// The crawler's declared identity, defined once.
//
// BOT_TOKEN is the product token a robots.txt author writes in a User-agent line, and it is
// what isAllowedByRobots matches on (it splits the full string at the first slash). BOT_UA is
// the header sent on every outbound request. The "+url" convention means "this is who I am",
// so that URL has to resolve: /about/bot exists and is in the sitemap. It was a 404 once,
// which left every site owner who looked us up in their access log with nothing to find.
export const BOT_TOKEN = "LegibilityBot";
export const BOT_VERSION = "0.1";
export const BOT_INFO_URL = `${APP_ORIGIN}/about/bot`;
export const BOT_UA = `${BOT_TOKEN}/${BOT_VERSION} (+${BOT_INFO_URL})`;

// A check-digit-valid example. Coverage and prices depend on the providers at read time.
export const DEMO_GTIN = "8076800195057";
export const DEMO_NAME = "Rook enamel kettle";
export const SHELL_KEY = "${LEGIBILITY_API_KEY:?Set LEGIBILITY_API_KEY first}";

// Closed examples only. Never interpolate arbitrary user input or credentials into a shell command.
export const demoCurl = (
  keyPlaceholder = SHELL_KEY,
  tool: "read_product" | "resolve_product" = "read_product",
) => {
  const body = tool === "read_product" ? { gtin: DEMO_GTIN } : { name: DEMO_NAME };
  return `curl -X POST ${API_BASE}/${tool} \\
  -H "authorization: Bearer ${keyPlaceholder}" \\
  -H "content-type: application/json" \\
  -d '${JSON.stringify(body)}'`;
};
