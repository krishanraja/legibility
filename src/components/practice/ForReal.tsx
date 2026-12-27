import { Button } from "@/components/ui/button";

/** Where somebody goes from here when their agent is going to a shop that exists. */
export function ForReal() {
  return (
    <section className="band">
      <div className="wrap grid gap-6 min-[1000px]:grid-cols-2 min-[1000px]:gap-16">
        <h2 className="headline-row max-w-[16em]">For developers: check a real product first</h2>
        <div className="grid justify-items-start gap-6">
          <p className="max-w-[33em] text-[1.1875rem]">
            If you write software that buys from real shops, it can ask us about a product first.
            Send us the address of a product page or a barcode. We send back the name, price and
            stock that we found, and when. If we are not sure, we say so. Your software should still
            check the price at the shop before it orders.
          </p>
          <Button asChild size="lg">
            <a href="/docs/quickstart">Read the developer guide</a>
          </Button>
        </div>
      </div>
    </section>
  );
}
