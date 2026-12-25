import type { KeptDay } from "@/lib/api/sale-answer";
import { onDay, price } from "./format";

/** What the page said on each day, newest first. */
export function KeptDays({ days }: { days: KeptDay[] }) {
  return (
    <ul className="mt-6 divide-y divide-hairline border-y border-hairline">
      {[...days].reverse().map((day) => (
        <li key={day.day} className="grid gap-1 py-3 text-sm sm:grid-cols-[11rem_1fr] sm:gap-4">
          <time dateTime={day.day} className="text-muted-foreground">
            {onDay(day.day)}
          </time>
          <div className="min-w-0 space-y-1 break-words">
            <p className="tabular-nums">
              {price(day.price, day.currency)}
              {day.earlier_price_shown !== null &&
                `, shown beside an earlier ${price(day.earlier_price_shown, day.currency)}`}
            </p>
            {day.sale_words.map((words) => (
              <p key={words} className="text-muted-foreground">
                “{words}”
              </p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
