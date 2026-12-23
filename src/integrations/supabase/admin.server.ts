import { z } from "zod";
import { confirmedLookup } from "@/lib/api/unavailable";
import { supabaseAdmin } from "./client.server";

// Share all admin gates. A failed role lookup authorises nothing and should give
// the operator a chance to retry, never a misleading permission decision.
export async function isAdmin(userId: string) {
  const roles = await confirmedLookup(
    "role",
    () =>
      supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "admin")
        .retry(false),
    z.array(z.object({ role: z.literal("admin") })).max(1),
  );
  return roles.length === 1;
}
