import { Link } from "@tanstack/react-router";

export function WebhookStatus() {
  return (
    <>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Webhooks are planned. You can{" "}
        <Link to="/docs/api/read-product" className="text-signal underline underline-offset-4">
          look up a product by URL or barcode
        </Link>{" "}
        now. The API returns the result in the same request.
      </p>
      <div className="mt-8 rounded-md border border-hairline bg-surface p-6">
        <h2 className="font-display text-2xl">What would you like to track?</h2>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
          We’re considering signed notifications for price changes and items coming back into stock.
          Tell us which change matters to you and what your system would do next.
        </p>
        <a
          href="mailto:founders@legibility.io?subject=Webhooks"
          className="mt-4 inline-flex min-h-11 items-center rounded-sm border border-hairline px-3 py-2 font-mono text-xs text-foreground hover:border-signal hover:text-signal"
        >
          Request webhooks
        </a>
      </div>
    </>
  );
}
