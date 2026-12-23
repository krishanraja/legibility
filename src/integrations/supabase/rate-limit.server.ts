// Server-only per-plan rate limiting (60s window count via the rate_check RPC).
import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { z } from "zod";
import { confirmedLookup } from "@/lib/api/unavailable";

const rateRows = z.tuple([
  z
    .object({
      allowed: z.boolean(),
      used: z.int().nonnegative(),
      lim: z.int().positive(),
      reset_seconds: z.int().positive(),
    })
    .refine((row) => row.allowed === row.used < row.lim),
]);

export type RateResult = { allowed: boolean; used: number; limit: number; reset: number };

export async function rateCheck(userId: string): Promise<RateResult> {
  const [row] = await confirmedLookup(
    "rate",
    () => supabaseAdmin.rpc("rate_check", { _user_id: userId }),
    rateRows,
  );
  return { allowed: row.allowed, used: Number(row.used), limit: row.lim, reset: row.reset_seconds };
}

export function rateHeaders(r: RateResult): Record<string, string> {
  return {
    "x-ratelimit-limit": String(r.limit),
    "x-ratelimit-remaining": String(Math.max(0, r.limit - r.used)),
    "x-ratelimit-reset": String(r.reset),
  };
}
