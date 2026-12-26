// What a seal says. A seal is one short statement, stored as the exact text that was
// fingerprinted, so that anyone can fingerprint it again and get the same answer.
import { createHash } from "node:crypto";
import { z } from "zod";
import { isPublicPage, privateReference, publicReference } from "./public-reference";
import type { WorkerEnvelope } from "./worker-result";

export const fingerprint = (text: string | Buffer) =>
  createHash("sha256").update(text).digest("hex");

/** Words shown on the page. An email address or a token in them means it was not a public page. */
const shown = (most: number) =>
  z
    .string()
    .trim()
    .max(most)
    .refine((text) => !privateReference(text.replaceAll("%", " percent ")));

export const sealRequest = z.strictObject({
  page: z.string().refine(isPublicPage).transform(publicReference),
  title: shown(300),
  seen_at: z.iso.datetime(),
  price: shown(60).nullable(),
  was: shown(60).nullable(),
  words: z.array(shown(300)).max(8),
  files: z
    .array(
      z.strictObject({
        name: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,39}$/),
        bytes: z
          .int()
          .positive()
          .max(200 * 1024 * 1024),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
      }),
    )
    .min(1)
    .max(6),
  tool: z.string().regex(/^[a-z0-9 ./-]{1,40}$/i),
});
export type SealRequest = z.infer<typeof sealRequest>;

export const PAGE_NOTE =
  "Sent from a person's own browser. Legibility did not open the page itself. The files stayed with that person.";
export const READ_NOTE = "Read by Legibility from the public page or its public product data.";

/** The statement for a page a person kept with the browser button. */
export function pageStatement(id: string, request: SealRequest, received: Date): string {
  const { page, ...rest } = request;
  return JSON.stringify({
    v: 1,
    kind: "page",
    id,
    page,
    received_at: received.toISOString(),
    ...rest,
    note: PAGE_NOTE,
  });
}

/** The statement for a product read, or null when no product came back or it has no page. */
export function readStatement(
  id: string,
  envelope: WorkerEnvelope,
): { page: string; statement: string } | null {
  const page = envelope.input.url ?? envelope.sources[0]?.url;
  const { product } = envelope;
  if (!product || !page) return null;
  const statement = JSON.stringify({
    v: 1,
    kind: "read",
    id,
    page,
    read_at: envelope.as_of,
    request_id: envelope.request_id,
    title: product.title,
    price: product.price,
    availability: product.availability,
    confidence: envelope.confidence,
    answer_sha256: fingerprint(JSON.stringify(envelope)),
    note: READ_NOTE,
  });
  return { page, statement };
}
