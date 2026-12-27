/**
 * A date, or a date and time, inside a headline. The month stays with its year and the hour with
 * its zone. The whole date stays on one line wherever the line has room for it.
 */
export function HeldDate({ when }: { when: string }) {
  const [date, time] = when.split(" at ");
  return (
    <>
      <span className="min-[701px]:inline-block">{date.replace(/ (?=\d{4}$)/, "\u00a0")}</span>
      {time && ` at ${time.replace(" ", "\u00a0")}`}
    </>
  );
}
