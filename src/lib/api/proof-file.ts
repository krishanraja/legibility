// The file a buyer of a sealed page takes away. Everything needed to check it without Legibility
// is inside: the exact line, the words, the day's list, the day's seal and the outside stamp.
// The buyer's own browser puts the file together, because many days are too big for one answer.
import { z } from "zod";
import { keptDay, SALE_LIMITS, type KeptDay } from "./sale-answer";

export const proofRows = z.array(
  z.object({
    day: z.iso.date(),
    n: z.int().nonnegative(),
    shop: z.string(),
    line: z.string(),
    words: z.array(z.string()),
    row_list: z.string(),
    seal: z.string(),
    stamp: z.string(),
    stamped_at: z.string(),
  }),
);
export type ProofRow = z.infer<typeof proofRows>[number];

/** What one proved day says, for the note in the file. */
export function provedDay(row: ProofRow): KeptDay & { stamped_at: string } {
  const claims = z.object({ claims: z.string().optional() }).parse(JSON.parse(row.line)).claims;
  // The sale words are a JSON list of what the page showed. The other words are the page's own data.
  const sale = claims ? (row.words.find((words) => words.startsWith('["')) ?? null) : null;
  return { ...keptDay({ ...row, sale, sealed: true }), stamped_at: row.stamped_at };
}

type Entry = { name: string; body: Uint8Array<ArrayBuffer> };
const bytes = (text: string) => new TextEncoder().encode(text);
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The check number every zip entry carries. */
function crc(data: Uint8Array): number {
  let sum = 0xffffffff;
  for (const byte of data) {
    sum ^= byte;
    for (let i = 0; i < 8; i++) sum = (sum >>> 1) ^ (0xedb88320 & -(sum & 1));
  }
  return ~sum >>> 0;
}

/** A plain zip with nothing squeezed, so any computer opens it. */
export function zip(entries: Entry[]): Blob {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  let listed = 0;
  for (const { name, body } of entries) {
    const label = bytes(name);
    // Version 2.0, UTF-8 names, stored, and one fixed date so the same proof is the same file.
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true);
    head.setUint16(12, 0x0021, true);
    head.setUint32(14, crc(body), true);
    head.setUint32(18, body.length, true);
    head.setUint32(22, body.length, true);
    head.setUint16(26, label.length, true);
    const entry = new Uint8Array(46);
    entry.set([0x50, 0x4b, 0x01, 0x02, 20, 0]);
    entry.set(new Uint8Array(head.buffer, 4), 6);
    new DataView(entry.buffer).setUint32(42, at, true);
    parts.push(new Uint8Array(head.buffer), label, body);
    index.push(entry, label);
    at += 30 + label.length + body.length;
    listed += 46 + label.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, listed, true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...index, new Uint8Array(end.buffer)], { type: "application/zip" });
}

const amount = (value: number | null, currency: string | null) =>
  value === null ? "none shown" : `${value.toFixed(2)} ${currency ?? ""}`.trim();

function note(page: string, rows: ProofRow[]): string {
  const days = rows
    .map(provedDay)
    .map((day) =>
      [
        `${day.day}, read at ${day.read_at}`,
        `  Price: ${amount(day.price, day.currency)}`,
        `  Earlier price the page showed: ${amount(day.earlier_price_shown, day.currency)}`,
        ...day.sale_words.map((words) => `  Sale words: ${words}`),
        `  Signed by the outside clock at ${day.stamped_at}`,
      ].join("\n"),
    );
  return `What this page said
${page}

${days.join("\n\n")}

What is in each day's folder
  page.json   what the page said that day, exactly as it was kept
  words-*.txt the words page.json points to, by their fingerprint
  rows.txt    one fingerprint for every page read that day
  seal.json   the day's seal, with the fingerprint of rows.txt in it
  seal.tsr    DigiCert's signature over seal.json, with its date

Check it without us, inside a day's folder
  1. sha256sum page.json          The result is one of the lines in rows.txt.
  2. sha256sum rows.txt           The result is in seal.json, beside "rows/".
  3. openssl ts -verify -in seal.tsr -data seal.json -CAfile DigiCertTrustedRootG4.crt.pem
     It answers "Verification: OK". Get that certificate from DigiCert, not from us:
     https://cacerts.digicert.com/DigiCertTrustedRootG4.crt.pem

What it does not show
  ${SALE_LIMITS}
`;
}

export function proofFile(page: string, rows: ProofRow[]): Blob {
  return zip([
    { name: "READ-ME.txt", body: bytes(note(page, rows)) },
    ...rows.flatMap((row) => [
      { name: `${row.day}/page.json`, body: bytes(row.line) },
      ...row.words.map((words, i) => ({
        name: `${row.day}/words-${i + 1}.txt`,
        body: bytes(words),
      })),
      { name: `${row.day}/rows.txt`, body: bytes(row.row_list) },
      { name: `${row.day}/seal.json`, body: bytes(row.seal) },
      { name: `${row.day}/seal.tsr`, body: fromBase64(row.stamp) },
    ]),
  ]);
}
