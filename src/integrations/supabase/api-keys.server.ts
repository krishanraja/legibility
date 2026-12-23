// Server-only API-key helpers. The .server.ts suffix keeps this out of the client bundle.
// Keys are shown once at creation; only the SHA-256 hash is stored (key_hash is service-role-only).
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";
import { confirmedLookup } from "@/lib/api/unavailable";

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

// lgk_ + 24 random bytes (base64url). Returned in full ONCE; we persist only the hash.
export function generateKeyMaterial() {
  const secret = randomBytes(24).toString("base64url");
  const key = `lgk_${secret}`;
  return { key, prefix: key.slice(0, 12), last_four: key.slice(-4), key_hash: hashKey(key) };
}

// A missing response body must not be mistaken for a successful query
// with no match. Keep the row array intact until it has been checked.
const activeKeys = z
  .array(
    z.object({
      id: z.guid(),
      user_id: z.guid(),
      revoked_at: z.null(),
      last_used_at: z.string().nullable(),
    }),
  )
  .max(1);

// Validate a presented key: hash -> lookup non-revoked. Returns the principal, or null when the
// key is unknown or revoked. When the lookup itself fails it throws LookupUnavailable: the caller
// is still refused, but with a 503, never told that a good key is bad.
//
// A2: `client` is the caller's client name (the REST User-Agent's first product token). On a
// key's first use (last_used_at still null) it is kept as the first client that used the key.
export async function validateApiKey(
  presented: string | null,
  opts: { client?: string | null } = {},
): Promise<{ userId: string; keyId: string } | null> {
  if (!presented || !presented.startsWith("lgk_")) return null;
  const key_hash = hashKey(presented);
  const [data] = await confirmedLookup(
    "key",
    () =>
      supabaseAdmin
        .from("api_keys")
        .select("id, user_id, revoked_at, last_used_at")
        .eq("key_hash", key_hash)
        .is("revoked_at", null),
    activeKeys,
  );
  if (!data) return null;
  // last_used_at is touched alongside the awaited usage write in the caller (serverless
  // freezes the function after the response, so fire-and-forget writes are lost).
  if (opts.client && data.last_used_at == null) await recordKeyClient(data.id, opts.client);
  return { userId: data.user_id, keyId: data.id };
}

// A2: keep the first client that used a key. Once only (the database ignores a second), and
// best-effort: attribution never fails or slows a call by more than one write.
export async function recordKeyClient(keyId: string, client: string | null): Promise<void> {
  if (!client) return;
  try {
    await supabaseAdmin.rpc("record_key_client", { _key_id: keyId, _client: client });
  } catch {
    /* attribution best-effort */
  }
}

// A missing write reply is ambiguous. Read the exact row once without
// repeating the mutation. Never query by, store or reconstruct a secret.
async function confirmKey(userId: string, id: string) {
  try {
    const { data, error, status } = await supabaseAdmin
      .from("api_keys")
      .select("id,user_id,key_hash,revoked_at")
      .eq("id", id)
      .eq("user_id", userId)
      .retry(false)
      .single();
    if (status === 200 && error === null && data?.id === id && data.user_id === userId) return data;
  } catch {
    // A second outage leaves the action unconfirmed.
  }
  return null;
}

function revoked(
  row: { id: string; user_id: string; revoked_at: string | null } | null,
  userId: string,
  id: string,
) {
  return (
    row?.id === id &&
    row.user_id === userId &&
    typeof row.revoked_at === "string" &&
    Number.isFinite(Date.parse(row.revoked_at))
  );
}

export async function revokeKey(userId: string, id: string) {
  try {
    const { error, data, status } = await supabaseAdmin
      .from("api_keys")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId)
      .is("revoked_at", null)
      .select("id,user_id,revoked_at")
      .single();
    if (status === 200 && error === null && revoked(data, userId, id)) return;
  } catch {
    // Read back the result as for a lost response below.
  }
  if (!revoked(await confirmKey(userId, id), userId, id)) throw new Error("Could not revoke key.");
}

export type IssuedKey = { key: string; prefix: string; last_four: string; keyId: string };

/**
 * Issue a key to an account, the one way the dashboard and the Founding 200 page both do it:
 * one active key per account (v1), the full key returned once, only its hash stored, and the
 * session's attribution touch (A2) attached. Returns null when the account already has an
 * active key; throws when the key cannot be written. Attribution is best-effort.
 */
export async function issueKey(
  userId: string,
  name: string,
  cookieHeader: string | null | undefined,
  firstOnly = false,
): Promise<IssuedKey | null> {
  // Reopening a test report must never undo a deliberate revocation. Only
  // the explicit dashboard action can replace an earlier key.
  const lookup = supabaseAdmin.from("api_keys").select("id").eq("user_id", userId);
  const {
    data: existing,
    error: lookupError,
    status: readStatus,
  } = await (firstOnly ? lookup.limit(1) : lookup.is("revoked_at", null));
  if (readStatus !== 200 || lookupError || !Array.isArray(existing))
    throw new Error("Could not check your current keys.");
  if (existing.length >= 1) return null;

  const mat = generateKeyMaterial();
  const id = randomUUID();
  let confirmed = false;
  try {
    const { data, error, status } = await supabaseAdmin
      .from("api_keys")
      .insert({
        id,
        user_id: userId,
        name,
        prefix: mat.prefix,
        key_hash: mat.key_hash,
        last_four: mat.last_four,
      })
      .select("id")
      .single();
    if (error?.code === "23505") return null;
    confirmed = status === 201 && error === null && data?.id === id;
  } catch {
    // The insert may already have committed.
  }
  if (!confirmed) {
    const row = await confirmKey(userId, id);
    if (row?.revoked_at !== null || row.key_hash !== mat.key_hash)
      throw new Error("Could not create key.");
  }

  try {
    const { touchFromCookie } = await import("@/lib/api/attribution");
    const touch = touchFromCookie(cookieHeader, new Date());
    const { error: touchError } = await supabaseAdmin.rpc("record_key_creation", {
      _key_id: id,
      _touch: touch,
    });
    if (touchError) console.error("[keys] key touch not recorded", touchError.code);
  } catch {
    /* attribution best-effort */
  }
  return { key: mat.key, prefix: mat.prefix, last_four: mat.last_four, keyId: id };
}
