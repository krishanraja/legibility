import type { ReactNode } from "react";

/** Label on the left, what was said on the right: an ink rule on top, a hairline between lines. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="rows facts mt-10 max-w-[62rem]">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="font-[650]">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
