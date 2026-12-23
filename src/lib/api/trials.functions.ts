import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * A8: the Trials tab on /dashboard/waitlist. Krish's own click there is the provisioning
 * approval; the growth engine only ever proposes a grant. Admin-gated like the waitlist and the
 * internal list; every grant and every early end is written to audit_log. Never calls Stripe.
 */

export const getTrials = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ page: z.int().nonnegative().max(2147483647) }))
  .handler(async ({ context, data }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return { admin: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { trialPage } = await import("@/lib/api/trial-report");

    const result = await supabaseAdmin.rpc("admin_trial_page", {
      _actor: userId,
      _page: data.page,
    });
    const report = trialPage.safeParse(result.data);
    if (
      result.status !== 200 ||
      result.error ||
      !report.success ||
      report.data.page !==
        Math.min(data.page, Math.max(0, Math.ceil(report.data.count / report.data.page_size) - 1))
    )
      throw new Error("Could not verify trial data.");
    return { admin: true as const, ...report.data };
  });

const refused = (message: string) => ({ ok: false as const, message });
const unconfirmed = refused(
  "We could not confirm the change. Check the trial list before trying again.",
);

export const grantTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      identifier: z.string().trim().min(1).max(320),
      allowance: z.number().int().optional(),
      days: z.number().int().optional(),
      estimatedFuseCents: z.int().positive().optional(),
      invitationId: z.string().max(120).optional(),
      costFuseCents: z.number().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return refused("Only an admin can change a trial.");
    const { parseGrantForm, grantErrorMessage, trialFuseCents } = await import("@/lib/api/trial");
    const { parseAccountIdentifier } = await import("@/lib/api/internal-accounts");
    const parsed = parseGrantForm(data);
    if (!parsed.ok) return refused(parsed.message);
    const who = parseAccountIdentifier(data.identifier);
    if (!who) return refused("Enter an account ID or the account's sign-in address.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let fuse = parsed.form.costFuseCents;
    if (fuse === null) {
      const { measuredTrialCost } =
        await import("@/integrations/supabase/trial-measurement.server");
      const sample = await measuredTrialCost().catch(() => null);
      if (!sample) return refused("Could not verify the cost limit. Try again.");
      fuse = trialFuseCents(parsed.form.allowance, sample);
      if (fuse >= 10_000_000_000)
        return refused(
          "The estimated cost limit is too large. Reduce the allowance or enter a lower limit.",
        );
      if (data.estimatedFuseCents !== fuse)
        return refused(
          "The estimated cost limit changed. Check the new limit before granting the trial.",
        );
    }
    const result = await supabaseAdmin.rpc("admin_grant_trial", {
      _actor: userId,
      _account_id: who.kind === "id" ? who.id : null,
      _email: who.kind === "email" ? who.email : null,
      _allowance: parsed.form.allowance,
      _days: parsed.form.days,
      _cost_fuse_cents: fuse,
      _invitation_id: parsed.form.invitationId,
    });
    if (result.error?.message === "admin_unknown_account")
      return refused("No single account matches that ID or current sign-in address.");
    if (result.error) return refused(grantErrorMessage(result.error, unconfirmed.message));
    if (result.status !== 200 || result.data !== true) return unconfirmed;
    return { ok: true as const };
  });

export const endTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ accountId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    const { isAdmin } = await import("@/integrations/supabase/admin.server");
    if (!(await isAdmin(userId))) return refused("Only an admin can change a trial.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("admin_end_trial", {
      _actor: userId,
      _account_id: data.accountId,
    });
    if (result.status !== 200 || result.error || typeof result.data !== "boolean")
      return unconfirmed;
    if (!result.data) return refused("This trial is no longer available to end. Check the list.");
    return { ok: true as const };
  });
