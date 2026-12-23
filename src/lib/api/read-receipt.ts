import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { confirmedLookup, LookupUnavailable } from "./unavailable";

const admission = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("reserved"), delivery_id: z.uuid() }),
  z.strictObject({ state: z.enum(["conflict", "pending", "revoked", "busy"]) }),
  z.strictObject({
    state: z.literal("recorded"),
    status: z.int().min(100).max(599),
    request_id: z
      .string()
      .regex(/^req_[a-z0-9_-]{1,96}$/i)
      .nullable(),
    billable: z.boolean(),
  }),
]);
type Admission =
  | { ok: true; deliveryId: string }
  | {
      ok: false;
      status: 401 | 409 | 422 | 429;
      body: {
        error: string;
        message: string;
        receipt?: { request_id: string | null; billable: boolean; status: number };
      };
      retry?: string;
    };
const digest = (s: string) => createHash("sha256").update(s).digest("hex");

// A receipt prevents duplicate charges. It does not store or return the
// old product, which might be stale or subject to a new takedown.
export async function reserveRead(
  principal: { userId: string; keyId: string },
  operation: string,
  input: object,
  retryKey: string | null,
  fanout = 1,
  inspectOnly = false,
): Promise<Admission> {
  if (retryKey !== null && !/^[A-Za-z0-9_.:-]{1,128}$/.test(retryKey)) {
    return {
      ok: false,
      status: 422,
      body: {
        error: "invalid_retry_key",
        message:
          "Use 1 to 128 letters, digits, dots, dashes, underscores or colons for Idempotency-Key.",
      },
    };
  }
  const deliveryId = inspectOnly ? null : randomUUID();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await confirmedLookup(
    "reservation",
    () =>
      supabaseAdmin.rpc("reserve_product_read", {
        _user_id: principal.userId,
        _key_id: principal.keyId,
        _delivery_id: deliveryId,
        _fanout: fanout,
        _retry_hash: retryKey ? digest(principal.userId + "\0" + retryKey) : null,
        _input_hash: retryKey ? digest(JSON.stringify([principal.userId, operation, input])) : null,
      }),
    admission,
  );
  switch (r.state) {
    case "reserved":
      if (r.delivery_id !== deliveryId) throw new LookupUnavailable("reservation", "mismatch");
      return { ok: true, deliveryId: r.delivery_id };
    case "revoked":
      return {
        ok: false,
        status: 401,
        body: { error: "unauthorized", message: "This key is no longer active." },
      };
    case "busy":
      return {
        ok: false,
        status: 429,
        retry: "5",
        body: {
          error: "allowance_busy",
          message: "Another read or a plan change affected your allowance. Try again shortly.",
        },
      };
    case "pending":
      return {
        ok: false,
        status: 409,
        retry: "5",
        body: {
          error: "read_pending",
          message: "This operation is already in progress. Retry with the same key.",
        },
      };
    case "conflict":
      return {
        ok: false,
        status: 409,
        body: {
          error: "idempotency_conflict",
          message:
            "This key was already used for different input. Choose another key for a new read.",
        },
      };
    case "recorded":
      // Older failed rows may still have a worker reference. Report the
      // recorded status and charge without reissuing an unusable ID.
      return {
        ok: false,
        status: 409,
        body: {
          error: "read_recorded",
          message: "The earlier call was recorded. This retry did not start another read.",
          receipt: {
            status: r.status,
            billable: r.billable,
            request_id: r.status === 200 ? r.request_id : null,
          },
        },
      };
  }
}

export const UNCERTAIN_USAGE = {
  error: "usage_unconfirmed",
  message:
    "We could not confirm the usage receipt. Check your usage before starting a new read. If you supplied an Idempotency-Key, reuse it.",
};
