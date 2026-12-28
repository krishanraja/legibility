// Offline test transport for the source side of the sweep. The caller owns
// either an in-memory database or a loopback PostgREST test instance.
import { publicDns } from "../src/lib/api/public-dns";
import { BOT_UA } from "../src/config/product";
import cohortData from "../src/data/cohorts.json";

export async function installSweepSources(
  database: (url: URL, init: RequestInit) => Response | Promise<Response>,
) {
  const { hostname, origin } = new URL(process.env.SUPABASE_URL!);
  if (hostname !== "fixture.invalid" && hostname !== "127.0.0.1")
    throw Error("Only local database fixtures are permitted.");
  const fixture = process.env.SCENARIO;
  publicDns.addresses = async () => [{ address: "93.184.216.34", family: 4, ttl: 0 }];
  if ((await publicDns.addresses("fixture.invalid"))[0]?.address !== "93.184.216.34")
    throw Error("DNS fixture unavailable");

  const checked = new Set<string>();
  const refused = new Set<string>();
  const first = cohortData.cohorts[0].sites[0].target;
  let fetched = 0;
  globalThis.fetch = async function (url, init) {
    const u = new URL(url.toString());
    if (u.origin === origin && u.pathname.startsWith("/rest/v1/")) return database(u, init ?? {});
    const host = new Headers(init?.headers).get("host");
    if (
      !host ||
      u.hostname !== "93.184.216.34" ||
      init?.tls?.serverName !== host ||
      init.keepalive !== false
    )
      process.exit(9);
    u.hostname = host;
    if (
      fixture === "missing-config" ||
      !init?.signal ||
      init.redirect !== "manual" ||
      new Headers(init.headers).get("user-agent") !== BOT_UA
    )
      process.exit(9);
    if (u.pathname === "/robots.txt") {
      if (fixture === "redirect-cr" && u.host === "shop.example")
        return new Response("User-agent: *\rDisallow: /private\r");
      if (fixture === "policy-wall") return new Response("<html>Sign in</html>");
      const unread = fixture === "policy-quarter" ? 5 : fixture === "policy-over-quarter" ? 6 : 0;
      if (refused.size < unread) {
        refused.add(u.origin);
        return new Response("", { status: refused.size === 1 ? 402 : 403 });
      }
      checked.add(u.origin);
      if (fixture === "robots" || (u.host === "shop.example" && fixture === "redirect-outage"))
        return new Response("", { status: 503 });
      if (fixture === "denied-path" || (fixture === "redirect-denied" && u.host === "shop.example"))
        return new Response("User-agent: *\nDisallow: /private");
      return new Response("User-agent: *\nAllow: /");
    }
    if (fixture === "robots" || !checked.has(u.origin) || u.pathname === "/private")
      process.exit(9);
    if (u.href === first && (fixture?.startsWith("redirect") || fixture === "denied-path")) {
      const location =
        fixture === "denied-path"
          ? "/private"
          : "https://shop.example/" +
            (["redirect-denied", "redirect-cr"].includes(fixture!) ? "private" : "public");
      return new Response(null, { status: 302, headers: { location } });
    }
    if (u.host === "shop.example") {
      if (fixture === "redirect-outage") process.exit(9);
      return new Response(
        '<meta property="og:title" content="Shoe"><meta property="og:type" content="product">',
        { headers: { "content-type": "text/html" } },
      );
    }
    if (fixture?.startsWith("refusal") && u.href === first)
      return new Response("", { status: 403 });
    const wall = { "payment-wall": 402, "robot-check": 202, busy: 429 }[fixture ?? ""];
    if (wall && u.href === first)
      return new Response(
        '<script type="application/ld+json">{"@type":"Organization","name":"Fixture"}</script>',
        { status: wall, headers: { "content-type": "text/html", "retry-after": "60" } },
      );
    if (fixture === "empty-page" && u.href === first)
      return new Response("", { headers: { "content-type": "text/html" } });
    if (fixture === "mixed-markup" && u.href === first)
      return new Response(
        '<script type="application/ld+json">{"@type":"Organization"}</script>' +
          '<script type="application/ld+json">{"@type":"Organization",}</script>',
        { headers: { "content-type": "text/html" } },
      );
    if (fixture === "markup") {
      const index = cohortData.cohorts
        .flatMap((c) => c.sites)
        .findIndex((site) => site.target === u.href);
      const block =
        '<script type="application/ld+json">{"@type":"Organization","name":"Workshop"}</script>';
      const external = block.replace("<script ", '<script src="" ');
      const examples = [
        external,
        block.replace('"Organization"', '"Organization","@type":"Thing"'),
        block.replace('"Organization"', '[null,"Organization"]'),
        block + "<div>".repeat(1025),
        external +
          '<meta property=" og:title " content="Workshop"><meta property="og:type" content="website">',
        "<template>" + block + "</template>",
        block.slice(0, -9),
      ];
      return new Response(examples[index] ?? block, { headers: { "content-type": "text/html" } });
    }
    if (fixture === "oversized" && u.href === first)
      return new Response(
        '<script type="application/ld+json">{"@type":"Organization"}</script>' +
          " ".repeat(2_000_001),
        { headers: { "content-type": "text/html" } },
      );
    fetched++;
    if (
      fixture === "timeout" ||
      (fixture === "quarter" && fetched <= 5) ||
      (fixture === "over-quarter" && fetched <= 6)
    )
      throw new DOMException("timed out", "TimeoutError");
    return new Response(
      '<script type="application/ld+json">{"@type":"Organization","name":"Fixture"}</script>',
      { headers: { "content-type": "text/html" } },
    );
  };
}
