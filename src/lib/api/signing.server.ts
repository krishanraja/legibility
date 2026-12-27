// Legibility's own signature, so that whoever receives a finding can check who made it, and that
// nothing in it changed, without asking us. The public half is at /.well-known/jwks.json.
//
// A signed finding is a compact JWS (RFC 7515) with an Ed25519 key. The text signed is the
// finding in the canonical JSON form of RFC 8785, so the same finding always gives the same text.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

type PublicJwk = { kty: "OKP"; crv: "Ed25519"; x: string };
type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
export type JsonObject = { readonly [key: string]: Json };

/** RFC 8785: keys in code unit order, no spaces, numbers as JavaScript already writes them. */
export function canonical(value: Json): string {
  if (typeof value === "number" && !Number.isFinite(value))
    throw new TypeError("Only finite numbers can be signed.");
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const fields = Object.entries(value as JsonObject).sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${fields.map(([key, field]) => `${JSON.stringify(key)}:${canonical(field)}`).join(",")}}`;
}

const encoded = (text: string) => Buffer.from(text).toString("base64url");

/** The key's name: the thumbprint RFC 7638 defines, so it always follows from the key itself. */
const named = ({ kty, crv, x }: PublicJwk) => {
  const kid = createHash("sha256").update(canonical({ crv, kty, x })).digest("base64url");
  return { kty, crv, x, kid, alg: "EdDSA", use: "sig" } as const;
};

/** The key in use, from LEGIBILITY_SIGNING_KEY (base64 PKCS 8), or null when none is set. */
function current() {
  const setting = process.env.LEGIBILITY_SIGNING_KEY?.trim();
  if (!setting) return null;
  const key = createPrivateKey({
    key: Buffer.from(setting, "base64"),
    format: "der",
    type: "pkcs8",
  });
  if (key.asymmetricKeyType !== "ed25519")
    throw new TypeError("LEGIBILITY_SIGNING_KEY must be an Ed25519 key.");
  return { key, jwk: named(createPublicKey(key).export({ format: "jwk" }) as PublicJwk) };
}

/** Whether findings can be signed at all. Nothing that promises a signature is sold without it. */
export const canSign = () => current() !== null;

/**
 * What /.well-known/jwks.json answers: the key in use, then the ones it replaced
 * (LEGIBILITY_RETIRED_KEYS, a JSON list of public keys), so older findings can still be checked.
 */
export function publicKeys() {
  const retired = JSON.parse(process.env.LEGIBILITY_RETIRED_KEYS || "[]") as PublicJwk[];
  const active = current();
  return { keys: [...(active ? [active.jwk] : []), ...retired.map(named)] };
}

/** Sign one finding. `type` says what kind it is, so one kind cannot be passed off as another. */
export function signed(type: string, finding: JsonObject): string {
  const active = current();
  if (!active) throw new Error("LEGIBILITY_SIGNING_KEY is not set.");
  const header = canonical({ alg: "EdDSA", kid: active.jwk.kid, typ: type });
  const text = `${encoded(header)}.${encoded(canonical(finding))}`;
  return `${text}.${sign(null, Buffer.from(text), active.key).toString("base64url")}`;
}

/** Check one of our own signed findings against our published keys. Null when it is not ours. */
export function opened(type: string, token: string): JsonObject | null {
  const [head, body, mark, extra] = token.split(".");
  if (!head || !body || !mark || extra !== undefined) return null;
  try {
    const header = JSON.parse(Buffer.from(head, "base64url").toString("utf8"));
    const jwk = publicKeys().keys.find(({ kid }) => kid === header.kid);
    if (!jwk || header.alg !== "EdDSA" || header.typ !== type) return null;
    const key = createPublicKey({ key: jwk, format: "jwk" });
    return verify(null, Buffer.from(`${head}.${body}`), key, Buffer.from(mark, "base64url"))
      ? JSON.parse(Buffer.from(body, "base64url").toString("utf8"))
      : null;
  } catch {
    return null;
  }
}
