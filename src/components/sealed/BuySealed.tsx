import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { KeptDay } from "@/lib/api/sale-answer";
import { orderPage } from "@/lib/api/sealed.functions";
import { dollars, EVERY_DAY_CENTS, offersEveryDay, ONE_DAY_CENTS } from "@/lib/api/sealed-order";
import { onDay } from "./format";

const failed = "The payment page did not open. Nothing was charged. Try again.";

/** Two things to buy, and only days that can be proved. */
export function BuySealed({ url, days }: { url: string; days: KeptDay[] }) {
  const sealed = days.filter((day) => day.sealed).reverse();
  const [day, setDay] = useState(sealed[0]?.day);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!day)
    return (
      <section className="band band-rule">
        <div className="wrap">
          <p className="max-w-[38em]">
            These days have no signature for one page alone, so there is no sealed page to buy yet.
          </p>
        </div>
      </section>
    );

  async function buy(chosen: string | null) {
    setBusy(true);
    setError(null);
    try {
      const order = await orderPage({ data: { url, day: chosen } });
      if (order.state === "open") return window.location.assign(order.url);
      setError(failed);
    } catch {
      setError(failed);
    }
    setBusy(false);
  }

  return (
    <section className="band band-rule">
      <div className="wrap split">
        <div>
          <h2>Take the proof with you</h2>
          <p className="mt-4 max-w-[38em]">
            A sealed page is what the page said on one day, its fingerprint, and DigiCert’s
            signature with the date. Anyone can check it without us.
          </p>
        </div>
        <div>
          <label className="block font-[650]" htmlFor="sealed-day">
            Day
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <select
              id="sealed-day"
              value={day}
              disabled={busy}
              onChange={(event) => setDay(event.target.value)}
              className="select-field"
            >
              {sealed.map((kept) => (
                <option key={kept.day} value={kept.day}>
                  {onDay(kept.day)}
                </option>
              ))}
            </select>
            <Button disabled={busy} onClick={() => void buy(day)}>
              {busy ? "Opening payment…" : `Buy this day, ${dollars(ONE_DAY_CENTS)}`}
            </Button>
          </div>
          {offersEveryDay(sealed.length) && (
            <p className="mt-4">
              Need them all?{" "}
              <button
                type="button"
                disabled={busy}
                onClick={() => void buy(null)}
                className="min-h-11 font-semibold underline"
              >
                Buy all {sealed.length} days, {dollars(EVERY_DAY_CENTS)}
              </button>
            </p>
          )}
          <p role="alert" className="mt-3 font-semibold text-destructive empty:hidden">
            {error}
          </p>
        </div>
      </div>
    </section>
  );
}
