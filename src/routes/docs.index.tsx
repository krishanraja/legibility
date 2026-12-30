import { createFileRoute } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";

/**
 * The docs landing page.
 *
 * It leads with the evidence calls, which are what the product is for and need no key. The
 * product readers follow for developers who look products up.
 */

export const Route = createFileRoute("/docs/")({
  head: () => ({
    meta: pageMeta({
      title: "Docs · Legibility",
      description:
        "Check a shop page and read its evidence pack over REST or MCP, free with no key. Read products by URL, barcode or name with an API key.",
      path: "/docs",
    }),
  }),
  component: () => (
    <article>
      <h1 className="max-w-[16em]">Legibility docs</h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Check a shop page and read its signed record over REST or MCP. Those calls are free and need
        no key. With a key you can also read products by address, barcode or name.
      </p>
      <p className="mt-4 text-muted-foreground">
        No software needed?{" "}
        <a className="underline" href="/check">
          Check a page in your browser
        </a>
        .
      </p>
      <div className="mt-10 grid grid-cols-1 gap-x-11 gap-y-8 sm:grid-cols-2">
        {[
          [
            "Evidence",
            "/docs/api/evidence",
            "Check a shop page and read the signed record. Free, with no key.",
          ],
          ["Quickstart", "/docs/quickstart", "Get a key, read a barcode and check the result."],
          ["read_product", "/docs/api/read-product", "URL or GTIN to a product object."],
          [
            "resolve_product",
            "/docs/api/resolve-product",
            "Find a candidate by name and check the match.",
          ],
          [
            "MCP",
            "/docs/mcp",
            "Connect an agent. Evidence tools are free. Product reads need a key.",
          ],
          [
            "More REST calls",
            "/docs/api/read-product#additional-tools",
            "Compare products, get a summary or report an outcome.",
          ],
          [
            "Errors and retries",
            "/docs/errors",
            "Recover from a dropped connection and check a receipt.",
          ],
        ].map(([t, h, d]) => (
          <a key={t} href={h} className="band-rule block pt-4 font-normal no-underline">
            <div className="font-display text-[1.375rem] leading-[1.18] text-balance underline decoration-2 min-[701px]:text-[1.625rem]">
              {t}
            </div>
            <div className="mt-2 text-base">{d}</div>
          </a>
        ))}
      </div>
    </article>
  ),
});
