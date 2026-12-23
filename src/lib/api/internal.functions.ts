import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  INTERNAL_CLASSES,
  internalListErrorMessage,
  parseAccountIdentifier,
} from "@/lib/api/internal-accounts";

// Each write is checked against the authenticated operator and audited in the
// same database transaction. The browser never supplies an acting account.
const classSchema = z.enum(INTERNAL_CLASSES);
const refused = (message: string) => ({ ok: false as const, message });
const denied = refused("Only an admin can change the internal list.");

function confirmation(result: {
  data: boolean | null;
  status: number;
  error: { message: string; code: string } | null;
}) {
  if (result.status === 200 && !result.error && typeof result.data === "boolean")
    return { ok: true as const, changed: result.data };
  if (result.error?.message === "admin_unknown_account")
    return refused("No single account matches that ID or current sign-in address.");
  if (result.error?.message === "admin_stale_record")
    return refused("This record changed. Check the refreshed list before deciding again.");
  return refused(
    internalListErrorMessage(
      result.error,
      "We could not confirm the change. Check the internal list before trying again.",
    ),
  );
}

export const getInternalList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ page: z.int().nonnegative().max(2147483647) }))
  .handler(async ({ context, data }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return { admin: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { internalPage } = await import("./internal-report");
    const result = await supabaseAdmin.rpc("admin_internal_page", {
      _actor: userId,
      _page: data.page,
    });
    const report = internalPage.safeParse(result.data);
    if (
      result.status !== 200 ||
      result.error ||
      !report.success ||
      report.data.page !==
        Math.min(data.page, Math.max(0, Math.ceil(report.data.count / report.data.page_size) - 1))
    )
      throw new Error("Could not verify the internal list.");
    return { admin: true as const, ...report.data };
  });

export const addInternalAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ identifier: z.string().trim().min(1).max(320), class: classSchema }))
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return denied;
    const who = parseAccountIdentifier(data.identifier);
    if (!who) return refused("Enter an account ID or a sign-in address.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return confirmation(
      await supabaseAdmin.rpc("admin_internal_account", {
        _actor: userId,
        _account_id: who.kind === "id" ? who.id : null,
        _email: who.kind === "email" ? who.email : null,
        _class: data.class,
        _expected_class: null,
        _expected_added_at: null,
      }),
    );
  });

export const removeInternalAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      accountId: z.uuid(),
      expectedClass: classSchema,
      addedAt: z.iso.datetime({ offset: true }),
    }),
  )
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return confirmation(
      await supabaseAdmin.rpc("admin_internal_account", {
        _actor: userId,
        _account_id: data.accountId,
        _email: null,
        _class: null,
        _expected_class: data.expectedClass,
        _expected_added_at: data.addedAt,
      }),
    );
  });

export const setInternalKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      keyId: z.uuid(),
      class: classSchema.nullable(),
      expectedClass: classSchema.nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return confirmation(
      await supabaseAdmin.rpc("admin_internal_key", {
        _actor: userId,
        _key_id: data.keyId,
        _class: data.class,
        _expected_class: data.expectedClass,
      }),
    );
  });
