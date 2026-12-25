// An outside clock's signature over a sealed text (RFC 3161), asked for and checked here.
//
// Legibility's own date proves nothing to somebody who does not trust Legibility. DigiCert's
// public time stamping service signs "this fingerprint existed at this second" and learns nothing
// else, because only the fingerprint is sent. The reply travels over plain HTTP, as the service
// is offered, so nothing in it is believed until its signature leads to DigiCert's root key.
// Anyone can repeat the check with `openssl ts -verify`, without us.
import { createHash, randomBytes, verify, X509Certificate } from "node:crypto";

export const CLOCK_URL = "http://timestamp.digicert.com";
export const CLOCK_NAME = "DigiCert";
/** SHA-256 of the public key of DigiCert Trusted Root G4, the root this clock hangs from. */
const DIGICERT_ROOT = "59df317bfa9f4f0ab7ca514d7772296aa2c765b87664d08b96e57399e364729c";

const SHA256 = "608648016503040201";
const SIGNED_DATA = "2a864886f70d010702";
const TIME_INFO = "2a864886f70d0109100104";
const MESSAGE_DIGEST = "2a864886f70d010904";
const TIME_STAMPING = "1.3.6.1.5.5.7.3.8";

export type Stamp = { reply: string; at: string };

export class ClockError extends Error {
  constructor(why: string) {
    super(why);
    this.name = "ClockError";
  }
}
function must(ok: unknown, why: string): asserts ok {
  if (!ok) throw new ClockError(why);
}

type Part = { tag: number; body: Buffer; raw: Buffer };

/** The values written one after another in a DER body. */
function parts(buffer: Buffer): Part[] {
  const found: Part[] = [];
  let at = 0;
  while (at < buffer.length) {
    let size = buffer.readUInt8(at + 1);
    let head = 2;
    if (size > 127) {
      const bytes = size - 128;
      must(bytes >= 1 && bytes <= 4, "The reply is not well formed.");
      size = buffer.readUIntBE(at + 2, bytes);
      head += bytes;
    }
    const end = at + head + size;
    must(end <= buffer.length, "The reply is cut short.");
    found.push({
      tag: buffer[at],
      body: buffer.subarray(at + head, end),
      raw: buffer.subarray(at, end),
    });
    at = end;
  }
  return found;
}
const hex = (part: Part) => part.body.toString("hex");
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

/** The request: version 1, the fingerprint, a number used once, and "send your certificates". */
export function clockRequest(data: string, nonce: Buffer): Buffer {
  const imprint = Buffer.from(sha256(data), "hex");
  return Buffer.concat([
    Buffer.from("3043020101", "hex"),
    Buffer.from("3031300d0609" + SHA256 + "05000420", "hex"),
    imprint,
    Buffer.from([0x02, 0x08]),
    nonce,
    Buffer.from("0101ff", "hex"),
  ]);
}

/**
 * The second the outside clock signed, or a ClockError saying what is wrong. Checks that the
 * reply is about exactly this text, that its signature is good, that the signer may stamp time,
 * and that the chain ends at the pinned root.
 */
export function readStamp(reply: Buffer, data: string, nonce?: Buffer): string {
  const [status, token] = parts(parts(reply)[0].body);
  must(["00", "01"].includes(hex(parts(status.body)[0])), "The clock did not grant a stamp.");
  const [type, content] = parts(token.body);
  must(hex(type) === SIGNED_DATA, "The reply holds no signature.");
  const signed = parts(parts(content.body)[0].body);
  const [infoType, infoBox] = parts(signed[2].body);
  must(hex(infoType) === TIME_INFO, "The reply is not a time stamp.");
  const info = parts(infoBox.body)[0].body;

  const fields = parts(parts(info)[0].body);
  const [method, imprint] = parts(fields[2].body);
  must(hex(parts(method.body)[0]) === SHA256, "The stamp uses another kind of fingerprint.");
  must(hex(imprint) === sha256(data), "The stamp is for another text.");
  const echoed = fields.slice(5).find((part) => part.tag === 0x02);
  must(!nonce || echoed?.body.equals(nonce), "The stamp answers another request.");
  const second = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(?:\.\d+)?Z$/.exec(
    fields[4].body.toString("latin1"),
  );
  must(second, "The stamp has no readable time.");
  const [, y, mo, d, h, mi, s] = second;
  const at = `${y}-${mo}-${d}T${h}:${mi}:${s}.000Z`;

  const certificates = parts(signed[3].body).map((part) => new X509Certificate(part.raw));
  const signer = parts(parts(signed[signed.length - 1].body)[0].body);
  const digest = (
    { "01": "sha256", "02": "sha384", "03": "sha512" } as Record<string, string | undefined>
  )[hex(parts(signer[2].body)[0]).slice(-2)];
  must(digest, "The stamp uses an unknown signature.");
  const attributes = signer[3];
  const claimed = parts(attributes.body)
    .map((part) => parts(part.body))
    .find(([name]) => hex(name) === MESSAGE_DIGEST)!;
  must(
    parts(claimed[1].body)[0].body.equals(createHash(digest).update(info).digest()),
    "The signed part does not match the time.",
  );
  const serial = hex(parts(signer[1].body)[1]).replace(/^0+/, "").toUpperCase();
  const signing = certificates.find((c) => c.serialNumber.replace(/^0+/, "") === serial);
  must(signing, "The reply came without the signer's certificate.");
  must(signing.keyUsage?.includes(TIME_STAMPING), "The signer may not stamp time.");
  // The attributes are signed as a SET, and travel under another tag.
  const covered = Buffer.concat([Buffer.from([0x31]), attributes.raw.subarray(1)]);
  must(verify(digest, covered, signing.publicKey, signer[5].body), "The signature is not good.");
  const time = Date.parse(at);
  const seen = new Set<X509Certificate>();
  let link: X509Certificate = signing;
  for (;;) {
    must(
      Date.parse(link.validFrom) <= time && time <= Date.parse(link.validTo),
      "A certificate was not valid at that time.",
    );
    if (sha256(link.publicKey.export({ type: "spki", format: "der" })) === DIGICERT_ROOT) return at;
    seen.add(link);
    const lower = link;
    const issuer = certificates.find(
      (c) => c.ca && !seen.has(c) && lower.checkIssued(c) && lower.verify(c.publicKey),
    );
    must(issuer, "The signature does not lead to the clock's own root.");
    link = issuer;
  }
}

/** Asks the clock to sign this text's fingerprint now. Throws when no good stamp comes back. */
export async function stampText(data: string): Promise<Stamp> {
  const nonce = randomBytes(8);
  // A positive number with no leading zero, so it comes back exactly as it was sent.
  nonce[0] = (nonce[0] & 0x3f) | 0x40;
  const response = await fetch(CLOCK_URL, {
    method: "POST",
    headers: { "content-type": "application/timestamp-query" },
    body: new Uint8Array(clockRequest(data, nonce)),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  must(response.ok, "The clock did not answer.");
  const reply = Buffer.from(await response.arrayBuffer());
  return { reply: reply.toString("base64"), at: readStamp(reply, data, nonce) };
}
