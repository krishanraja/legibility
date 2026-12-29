import { createFileRoute } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";

/**
 * The docs landing page.
 *
 * It opened "Legibility is a product-data primitive for agents", which is the old
 * positioning, on the page a crawler reaches at sitemap priority 0.9. llms.txt names the
 * primary audience as commercial owners of a catalogue and developers as secondary, so this
 * page now says which audience it is for rather than speaking as though it were the only one.
 */

export const Route = createFileRoute("/docs/")({
  head: () => ({
    meta: pageMeta({
      title: "Docs · Legibility",
      description:
        "Developer guides for reading a product by URL, barcode or name with the Legibility REST API and MCP server.",
      path: "/docs",
    }),
  }),
  component: () => (
    <article>
      <h1 className="max-w-[16em]">Legibility docs</h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Send a product URL, barcode or name to the REST API or connect an agent over MCP. Inspect
        the product, source and observation time before using a result.
      </p>
      <p className="mt-4 text-muted-foreground">
        Checking your own catalogue?{" "}
        <a className="underline" href="/">
          Test your homepage
        </a>{" "}
        without an account. For a single product,{" "}
        <a className="underline" href="/founding-200">
          try a product page or barcode
        </a>
        .
      </p>
      <div className="mt-10 grid grid-cols-1 gap-x-11 gap-y-8 sm:grid-cols-2">
        {[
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
