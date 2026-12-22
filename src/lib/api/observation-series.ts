// Which sweep observations are news.
//
// The index is a series of changes: one row each time a site's result differs from the last row
// stored for it. The database's unique index on (target, method, envelope_hash) cannot express
// "the last row" alone. With a plain content hash it also refuses a result the site had some time
// ago, so a site that was blocked, then readable, then blocked again stayed "readable" in public.
//
// So the stored hash is chained: the first row for a site carries its content hash, and every
// later one the hash of its content and the row it follows. The same sweep run twice still adds
// nothing, and a return to an old state is a new row.
import { createHash } from "node:crypto";

export type StoredObservation = { method: string; envelope_hash: string };

function follow(contentHash: string, previousHash: string): string {
  return createHash("sha256").update(`${previousHash}>${contentHash}`).digest("hex");
}

/**
 * The row to store, or null when the site is unchanged. `stored` is the site's newest rows,
 * newest first; two are enough. Rows written before the chain carry a plain content hash.
 */
export function nextObservation<T extends StoredObservation>(
  seen: T,
  stored: StoredObservation[],
): T | null {
  const [latest, previous] = stored;
  if (!latest) return seen;
  const same =
    latest.method === seen.method &&
    (latest.envelope_hash === seen.envelope_hash ||
      (previous !== undefined &&
        latest.envelope_hash === follow(seen.envelope_hash, previous.envelope_hash)));
  return same ? null : { ...seen, envelope_hash: follow(seen.envelope_hash, latest.envelope_hash) };
}
