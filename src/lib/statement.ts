// Reads one of our signed answers in the visitor's own browser. The answer travels in the part of
// the address after the "#", which a browser never sends to a server, so we do not see it.
// The checking uses only our published keys and the browser's own cryptography.
type Jwk = { kty: string; crv?: string; x?: string; kid?: string };
export type Finding = Record<string, unknown>;
export type Reading =
  /** We signed it and nothing in it changed. */
  | { state: "genuine"; type: string; finding: Finding }
  /** It says it is ours, and either it was changed or we never signed it. */
  | { state: "not_ours" }
  /** This browser cannot check an Ed25519 signature. The words are shown as unchecked. */
  | { state: "unchecked"; type: string; finding: Finding }
  /** Not a signed answer at all, or cut short. */
  | { state: "unreadable" };

const bytes = (part: string) =>
  Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
function read(part: string): Finding | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes(part)));
    return typeof value === "object" && value !== null ? (value as Finding) : null;
  } catch {
    return null;
  }
}

export async function readStatement(token: string, keys: Jwk[]): Promise<Reading> {
  const [head, body, mark, extra] = token.trim().split(".");
  if (!head || !body || !mark || extra !== undefined) return { state: "unreadable" };
  const header = read(head);
  const finding = read(body);
  if (!finding || typeof header?.typ !== "string") return { state: "unreadable" };
  const jwk = keys.find(({ kid }) => kid === header.kid);
  if (!jwk || header.alg !== "EdDSA") return { state: "not_ours" };
  let key: CryptoKey;
  try {
    const { kty, crv, x } = jwk;
    key = await crypto.subtle.importKey("jwk", { kty, crv, x }, "Ed25519", false, ["verify"]);
  } catch {
    return { state: "unchecked", type: header.typ, finding };
  }
  const text = new TextEncoder().encode(`${head}.${body}`);
  // A mark that is not base64 throws, and is as wrong as any other.
  const ours = await (async () => crypto.subtle.verify("Ed25519", key, bytes(mark), text))().catch(
    () => false,
  );
  return ours ? { state: "genuine", type: header.typ, finding } : { state: "not_ours" };
}
