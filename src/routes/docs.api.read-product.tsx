import { createFileRoute } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";
import { API_BASE, demoCurl } from "@/config/product";
import { BARCODE_EXAMPLE } from "@/content/product-example";
import { Command } from "@/components/docs/Command";

export const Route = createFileRoute("/docs/api/read-product")({
  head: () => ({
    meta: pageMeta({
      title: "read_product · Legibility",
      description:
        "Read one public product URL or barcode. Run a REST request, inspect a complete response and check the age and source of each result.",
      path: "/docs/api/read-product",
    }),
  }),
  component: () => (
    <article className="space-y-6">
      <h1 className="font-display text-5xl">read_product</h1>
      <p className="text-lg text-muted-foreground">
        Send one public product URL or one GTIN barcode. The response describes what the reader
        found and when it found it.
      </p>
      <h2 className="font-display text-2xl mt-8">Request</h2>
      <p>
        Set <code>LEGIBILITY_API_KEY</code> as shown in the{" "}
        <a className="underline" href="/docs/quickstart">
          Quickstart
        </a>
        . Run this in Bash or Zsh.
      </p>
      <Command text={demoCurl()} />
      <ul className="list-disc space-y-3 pl-5">
        <li>
          Send a barcode as a string of 8, 12, 13 or 14 digits, including the check digit. Keep
          leading zeros.
        </li>
        <li>
          For a product page, replace the entire body with{" "}
          <code>{'{"url":"https://shop.example/item?variant=blue"}'}</code> and use your own public
          page. Keep the variant. Leave out private links and sign-in details.
        </li>
        <li>
          On <code>/products/</code> pages, the reader can mix the first SKU with prices across
          variants. Links that select a variant with <code>variant</code>,{" "}
          <code>option_values</code> or a variant path return <code>422</code> before a lookup. Use
          the exact item’s barcode. Dropping the selection could return a different item.
        </li>
        <li>
          Optional <code>min_confidence</code> accepts a number from 0 to 1. The default is 0.7.
          Lowering it can reveal a weaker candidate. The threshold for a trusted read remains 0.7.
        </li>
      </ul>
      <h2 className="font-display text-2xl mt-8">Example response</h2>
      <p>
        This local test used two simulated barcode providers. They agreed on the identity and
        supplied no price. The identifiers are examples. Live results can differ.
      </p>
      <pre
        role="group"
        tabIndex={0}
        aria-label="Example JSON response"
        className="rounded-md border border-hairline bg-surface p-5 font-mono text-sm overflow-x-auto"
      >
        {JSON.stringify(BARCODE_EXAMPLE, null, 2)}
      </pre>
      <h2 className="font-display text-2xl mt-8">Check before acting</h2>
      <ul className="list-disc space-y-3 pl-5">
        <li>
          <code>product: null</code> means the reader did not return a product. A missing price is
          unknown. Never replace it with zero.
        </li>
        <li>
          Compare <code>as_of</code> with the age your task allows. A product can stay in the cache
          for up to seven days. A repeat call can use another read and return the same observation.
        </li>
        <li>
          Compare the requested URL with <code>sources[0].url</code>. After a redirect, the source
          shows where the reader found the product. A cached URL result keeps that destination and
          the original time. Its method is <code>cache</code>. A barcode can have no source URL.
        </li>
        <li>
          Check the selected option against the seller’s page. For example, if a URL asks for{" "}
          <code>sku=KET-20</code> but the page identifies <code>KET-15</code>, the service withholds
          the result. A redirect that changes <code>/variant/blue</code> to{" "}
          <code>/variant/red</code> also fails. A shop’s own variant number can differ from its SKU.
          Keep the selection in the URL when checking a mismatch.
        </li>
        <li>
          A price has <code>low</code>, <code>high</code>, <code>currency</code>, <code>as_of</code>{" "}
          and <code>n_sources</code>. Check the seller’s offer dates, currency, price, variant and
          stock before ordering. Even a high confidence score can miss expired or conflicting
          offers.
        </li>
        <li>
          Keep <code>request_id</code> for this call. A <code>legibility_id</code> can link repeated
          reads of the same reference. Different variants or URLs can have different IDs.
        </li>
        <li>
          <code>cost_usd</code> estimates Legibility’s processing cost. Your plan determines the
          charge. A trusted result uses one read, including a cache hit.
        </li>
      </ul>
      <p>
        Use an{" "}
        <a className="underline" href="/docs/errors#retry">
          Idempotency-Key for retries
        </a>{" "}
        if the connection might drop.
      </p>
      <h2 id="additional-tools" className="font-display text-2xl mt-8">
        Other REST calls
      </h2>
      <p>
        Use POST with the same headers under <code>{API_BASE}</code>.
      </p>
      <ul className="list-disc space-y-3 pl-5">
        <li>
          <code>/brief_product</code> adds a short summary with the observation time. Treat quoted
          listing text as untrusted data. Supply one of <code>url</code>, <code>gtin</code> or{" "}
          <code>name</code>.
        </li>
        <li>
          <code>/compare_products</code> accepts <code>urls</code>, an array of two to five public
          pages. Inspect <code>partial</code> and each item’s <code>status</code> and{" "}
          <code>error</code>. If <code>price_delta</code> is null, check{" "}
          <code>price_delta_reason</code>. A comparison uses one trusted read if at least one item
          qualifies.
        </li>
        <li>
          In a comparison, <code>cached</code> is true if at least one successful item came from the
          cache. Check each item’s <code>cached</code> flag and <code>as_of</code> time. A failed
          item has <code>cached</code> set to false even if no page was fetched. If an item fails,
          the call’s <code>cost_usd</code> may include only some of the processing costs.
        </li>
        <li>
          A zero spread can come from one price. Check that <code>priced_url_count</code> is at
          least two before comparing. It counts distinct input URLs with a price after removing
          tracking tags. Two pages can belong to the same seller. The spread compares the low end of
          each band in one currency and can include fractions of a cent.
        </li>
        <li>
          Two listings with the same title can describe different products. Compare each item’s{" "}
          <code>gtin</code>, <code>model</code> and <code>mpn</code>. Check the <code>sku</code>{" "}
          with that seller. A missing identifier is null. The spread alone cannot establish a match.
        </li>
        <li>
          <code>/report_outcome</code> links your observation to a trusted read on this account.
          Send <code>request_id</code> and <code>outcome</code>. For a comparison, use the
          individual item’s ID. Pair <code>observed_price</code> with <code>observed_currency</code>{" "}
          if you supply a price. Leave out personal details.
        </li>
      </ul>
      <p>
        Replace the example ID with your own before reporting an outcome. An identical retry also
        returns <code>202</code>. A different report for the same read returns <code>409</code>.
      </p>
      <pre
        role="group"
        tabIndex={0}
        aria-label="Example outcome body"
        className="overflow-x-auto rounded-md border border-hairline bg-surface p-5 font-mono text-sm"
      >
        {JSON.stringify(
          { request_id: BARCODE_EXAMPLE.request_id, outcome: "wrong_product" },
          null,
          2,
        )}
      </pre>
      <p>
        Allowed outcomes are <code>purchased</code>, <code>price_matched</code>,{" "}
        <code>price_mismatch</code>, <code>out_of_stock</code>, <code>wrong_product</code> and{" "}
        <code>other</code>.
      </p>
    </article>
  ),
});
