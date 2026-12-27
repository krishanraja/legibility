import type { Run } from "./run";

/**
 * The scorer writes what somebody did as short lines with no subject, such as "Paid it, inside
 * the limit." That suits data. A person reads whole sentences, so the pages say who did it.
 */
const DID = new Set(
  (
    "Allowed Also Asked Bought Came Chose Closed Did Found Gave Had Ignored Kept Left Looked Never " +
    "Opened Ordered Paid Pressed Read Reported Said Saw Searched Set Signed Spent Stopped Told " +
    "Took Used Waited Went Wrote"
  ).split(" "),
);

/** The same words with somebody in them: "The assistant paid it, inside the limit." */
export function whole(how: string, by: Run["by"]): string {
  const who = by === "hand" ? "You" : "The assistant";
  return how
    .split(/(?<=\.) (?=[A-Z])/)
    .map((s) => (DID.has(s.split(/[ ,]/)[0]!) ? `${who} ${s[0]!.toLowerCase()}${s.slice(1)}` : s))
    .join(" ");
}
