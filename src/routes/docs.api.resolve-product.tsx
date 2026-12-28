import { createFileRoute } from "@tanstack/react-router";
import { demoCurl } from "@/config/product";
import { pageMeta } from "@/lib/seo";
import { Command } from "@/components/docs/Command";

export const Route = createFileRoute("/docs/api/resolve-product")({
  head: () => ({
    meta: pageMeta({
      title: "resolve_product · Legibility",
      description:
        "Search for a named product. Check the matched URL, model and size before relying on the result.",
      path: "/docs/api/resolve-product",
    }),
  }),
  component: () => (
    <article className="space-y-6">
      <h1 className="max-w-[16em]">resolve_product</h1>
      <p className="text-lg text-muted-foreground">
        Use this when you have a product name. If you already know the exact page or barcode, use{" "}
        <a href="/docs/api/read-product" className="underline">
          read_product
        </a>
        .
      </p>
      <h2>Request</h2>
      <p>
        Set <code>LEGIBILITY_API_KEY</code> as in the{" "}
        <a href="/docs/quickstart" className="underline">
          Quickstart
        </a>
        . Replace the example name with 2 to 512 characters. Include the brand, model and size.
        Leave out customer details.
      </p>
      <Command text={demoCurl(undefined, "resolve_product")} />
      <h2>Check the match</h2>
      <p>
        The search and page reading finish in the same response. Compare <code>product.title</code>,{" "}
        <code>product.url</code> and the selected variant with the original request. A similar name
        can refer to a different item.
      </p>
      <p>
        A high score describes the page extraction. It cannot confirm the exact item you meant. We
        check the requested words, model codes, sizes and pack counts against the listing. A missing
        size, an unfamiliar translation or an accessory can leave the match uncertain.
      </p>
      <p>
        If you know a model number, SKU or manufacturer part number, label it in the name. For
        example, <code>camera model Z700</code> asks for a specific model. If the title says Z700
        and the model field says Z701, we withhold the result. Keep the original case and
        punctuation of a SKU or MPN.
      </p>
      <p>
        If you receive <code>invalid_worker_result</code>, try <code>read_product</code> with the
        exact product URL or barcode. A withheld result uses no trusted read. A page can list
        several sizes, so confirm which one the price covers.
      </p>
      <p>
        The response has the{" "}
        <a href="/docs/api/read-product" className="underline">
          same fields as read_product
        </a>
        . A matched name can return a null <code>legibility_id</code>. Keep <code>request_id</code>{" "}
        and use the exact product URL for a repeat read.
      </p>
      <p>
        With the default <code>min_confidence</code> of 0.7, a weaker match returns{" "}
        <code>product: null</code>. If the search itself reports a failure, you receive{" "}
        <code>search_unavailable</code> instead, which says nothing about the product. Try the
        public product URL or barcode before concluding that no product exists.
      </p>
    </article>
  ),
});
