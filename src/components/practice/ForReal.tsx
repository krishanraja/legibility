import { Button } from "@/components/ui/button";

/** Where somebody goes from here when their agent is going to a shop that exists. */
export function ForReal() {
  return (
    <section className="band">
      <div className="wrap grid gap-6 min-[1000px]:grid-cols-2 min-[1000px]:gap-16">
        <h2 className="headline-row max-w-[16em]">At a real shop, look the product up first</h2>
        <div className="grid justify-items-start gap-6">
          <p className="max-w-[36em] text-[1.1875rem]">
            Send Legibility a public product page or a barcode. It answers with what its reader
            found and when, and with no product when it is not sure enough. Your agent still checks
            the price and the terms at the shop before it orders.
          </p>
          <Button asChild size="lg">
            <a href="/docs/quickstart">Make a first read</a>
          </Button>
        </div>
      </div>
    </section>
  );
}
