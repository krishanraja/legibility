import { buttonVariants } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";

export function WebhookStatus() {
  return (
    <>
      <p className="mt-3">
        Webhooks are planned. You can{" "}
        <Link to="/docs/api/read-product" className="font-semibold underline">
          look up a product by URL or barcode
        </Link>{" "}
        now. The API returns the result in the same request.
      </p>
      <div className="band-rule mt-10 pt-6">
        <h2>What would you like to track?</h2>
        <p className="mt-3">
          We’re considering signed notifications for price changes and items coming back into stock.
          Tell us which change matters to you and what your system would do next.
        </p>
        <a
          href="mailto:founders@legibility.io?subject=Webhooks"
          className={buttonVariants({ variant: "outline", className: "mt-5 no-underline" })}
        >
          Request webhooks
        </a>
      </div>
    </>
  );
}
