import type { KeptDay } from "@/lib/api/sale-answer";
import { onDay, price } from "./format";

/** What the page said on each day, newest first. */
export function KeptDays({ days }: { days: KeptDay[] }) {
  return (
    <ul className="rows facts">
      {[...days].reverse().map((day) => (
        <li key={day.day}>
          <time dateTime={day.day} className="font-[650]">
            {onDay(day.day)}
          </time>
          <div className="min-w-0 space-y-1 break-words">
            <p className="tabular-nums">
              {price(day.price, day.currency)}
              {day.earlier_price_shown !== null &&
                `, shown beside an earlier ${price(day.earlier_price_shown, day.currency)}`}
            </p>
            {day.sale_words.map((words) => (
              <p key={words} className="text-base text-muted-foreground">
                “{words}”
              </p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
