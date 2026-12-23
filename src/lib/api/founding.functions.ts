import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * A3: the Founding 200 page's server side. The rules and words are in ./founding.ts; this
 * file only wires them to the request, the database and the worker.
 *
 * Server-side events for the export (A4): beta_page_viewed (once per hashed IP a day),
 * testbench_started, testbench_completed, founding_200_submitted (once per entry); email_verified
 * and key_created come from A2's functions.
 */

async function requestContext() {
  const { getRequest } = await import("@tanstack/react-start/server");
  const { clientIp } = await import("@/lib/api/rate-limit");
  const { touchFromCookie, channelLabel } = await import("@/lib/api/attribution");
  const request = getRequest();
  const cookie = request?.headers.get("cookie") ?? null;
  const touch = touchFromCookie(cookie, new Date());
  return {
    ip: request ? clientIp(request) : "unknown",
    cookie,
    source: channelLabel(touch),
  };
}

async function event(type: string, source: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin
    .from("growth_events")
    .insert({ type, account_id: null, source });
  if (error) console.error("[founding] event not recorded", type, error.code);
}

/**
 * What the page needs to render: the challenge's public site key, and whether a new key comes
 * with the default trial (FOUNDING_AUTO_TRIAL), which decides the offer the page states.
 */
export const getFoundingSetup = createServerFn({ method: "GET" }).handler(async () => {
  const { autoTrialEnabled } = await import("@/lib/api/trial");
  const { foundingSiteKey } = await import("@/lib/api/founding-setup.server");
  return {
    siteKey: foundingSiteKey(process.env),
    autoTrial: autoTrialEnabled(process.env),
  };
});

/** beta_page_viewed, once per hashed IP per UTC day. Never fails the page. */
export const recordFoundingView = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const key = process.env.EXPORT_ID_KEY;
    if (!key) return { ok: false };
    const { ipHash } = await import("@/lib/api/founding-ip.server");
    const ctx = await requestContext();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error, status, data } = await supabaseAdmin.rpc("record_founding_view", {
      _ip_hash: ipHash(ctx.ip, key),
      _source: ctx.source,
    });
    return { ok: status === 200 && !error && typeof data === "boolean" };
  } catch {
    return { ok: false };
  }
});

export type FoundingRunResult =
  | { ok: false; message: string }
  | {
      ok: true;
      entryId: string;
      trusted: boolean;
      report: import("@/lib/api/founding").FoundingReport;
    };

/** One test run, before any email: limits, challenge, the worker, the entry. */
export const runFoundingTest = createServerFn({ method: "POST" })
  .validator(
    z.object({
      input: z.string().max(2048),
      use_case: z.string().max(2000).optional(),
      interface: z.enum(["rest", "mcp"]).optional(),
      stores: z.string().max(500).optional(),
      token: z.string().max(2048).optional(),
    }),
  )
  .handler(async ({ data }): Promise<FoundingRunResult> => {
    const f = await import("@/lib/api/founding");
    const { workerConfig, selector, readProduct } = await import("@/lib/api/product-read.server");
    const { foundingSiteKey } = await import("@/lib/api/founding-setup.server");
    const config = workerConfig();
    const idKey = process.env.EXPORT_ID_KEY;
    if (!config || !idKey || !foundingSiteKey(process.env))
      return { ok: false, message: f.REFUSALS.paused };

    const parsed = f.parseFoundingForm(data);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    const form = parsed.form;
    const input = selector("read_product", { [form.input.kind]: form.input.value });
    if (!input) return { ok: false, message: f.REFUSALS.invalid_input };

    const ctx = await requestContext();
    if (!(await f.verifyTurnstile(data.token, process.env.TURNSTILE_SECRET_KEY, ctx.ip))) {
      return { ok: false, message: f.REFUSALS.challenge };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ipHash } = await import("@/lib/api/founding-ip.server");
    const { reserveFoundingRun, closeFoundingRun } =
      await import("@/integrations/supabase/founding-runs.server");
    const run = await reserveFoundingRun(ipHash(ctx.ip, idKey), form.input.domain);
    if (!run.ok) return run;

    await event("testbench_started", ctx.source);

    const answer = await readProduct(config, input);
    const { status, stamp, envelope, error: failure } = answer;
    const completed = await closeFoundingRun(
      run.id,
      status === 200 ? "done" : "failed",
      stamp.worker_cost_complete ? stamp.cost_usd : null,
    );
    if (failure === "offer_unverified")
      return {
        ok: false,
        message:
          "We could not verify this offer. Check the price and terms with the seller. This test was free.",
      };
    if (!completed || !envelope)
      return {
        ok: false,
        message: "We could not verify a result. You have not been charged. Try again in a minute.",
      };
    await event("testbench_completed", ctx.source);

    const trusted = f.isTrusted(stamp);
    const {
      data: entry,
      error,
      status: stored,
    } = await supabaseAdmin
      .from("founding_entries")
      .insert({
        run_id: run.id,
        use_case: form.use_case,
        interface: form.interface,
        stores: form.stores,
        input_kind: form.input.kind,
        input: form.input.value,
        real_input: f.isRealInput(form.input),
        trusted,
        // Keep the validated snapshot. A display citation is derived again
        // from the source record on each restore, never trusted from storage.
        result: answer.snapshot as never,
        source: ctx.source,
      })
      .select("id")
      .single();
    if (stored !== 201 || error || !entry || !z.guid().safeParse(entry.id).success)
      return { ok: false, message: f.REFUSALS.paused };
    return {
      ok: true,
      entryId: entry.id,
      trusted,
      report: f.reportFrom(envelope, form.input, envelope.sources[0]?.url),
    };
  });

/** The email step was submitted: founding_200_submitted, once per entry. */
export const submitFoundingEntry = createServerFn({ method: "POST" })
  .validator(z.object({ entryId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const {
      data: rows,
      error,
      status,
    } = await supabaseAdmin
      .from("founding_entries")
      .update({ submitted_at: new Date().toISOString() })
      .eq("id", data.entryId)
      .is("submitted_at", null)
      .select("source");
    if (status !== 200 || error || !Array.isArray(rows) || rows.length > 1) return { ok: false };
    const row = rows[0];
    if (row) await event("founding_200_submitted", row.source);
    return { ok: true };
  });

export type FoundingWelcome =
  | { ok: false; message: string }
  | {
      ok: true;
      key: string | null;
      keyId: string | null;
      keyHint: string | null;
      access: { plan: string; included: number; used: number; allowed: boolean } | null;
      trialUnconfirmed: boolean;
      trusted: boolean;
      input: { kind: "url" | "gtin"; value: string };
      report: import("@/lib/api/founding").FoundingReport;
      contact: string | null;
    };

/** After verification: link the entry, issue the key once, and hand back the report. */
export const claimFoundingEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ entryId: z.string().uuid() }))
  .handler(async ({ data, context }): Promise<FoundingWelcome> => {
    const userId = (context as { userId: string }).userId;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const claimed = await supabaseAdmin.rpc("claim_founding_entry", {
      _entry_id: data.entryId,
      _account_id: userId,
    });
    if (claimed.status !== 200 || claimed.error || typeof claimed.data !== "boolean")
      return {
        ok: false,
        message: "We could not confirm your account. Reload the page to try again.",
      };
    if (claimed.data !== true) {
      return {
        ok: false,
        message:
          "This link has expired or belongs to another account. Run the test again to start over.",
      };
    }
    const {
      data: entry,
      error: readError,
      status,
    } = await supabaseAdmin
      .from("founding_entries")
      .select("id, account_id, input_kind, input, trusted, result")
      .eq("id", data.entryId)
      .eq("account_id", userId)
      .single();
    if (
      status !== 200 ||
      readError ||
      !entry ||
      entry.id !== data.entryId ||
      entry.account_id !== userId ||
      typeof entry.trusted !== "boolean"
    )
      return { ok: false, message: "We could not open that report. Reload the page to try again." };
    const f = await import("@/lib/api/founding");
    const input = f.parseFoundingInput(entry.input);
    if (!input || !entry.result || input.kind !== entry.input_kind)
      return { ok: false, message: "The saved report is incomplete. Run a new test." };
    const { reviewSavedRead } = await import("@/lib/api/product-read.server");
    const result = await reviewSavedRead({ [input.kind]: input.value }, entry.result);
    if (!result.ok) return result;
    const report = f.reportFrom(result.envelope, input, result.envelope.sources[0]?.url);
    const trusted =
      entry.trusted &&
      f.isTrusted({ product_returned: !!report.title, confidence: report.confidence });
    const { contactFrom } = await import("@/lib/api/mcp-tools");
    const { entitlementCheck } = await import("@/integrations/supabase/entitlement.server");

    const ctx = await requestContext();
    const { issueKey } = await import("@/integrations/supabase/api-keys.server");
    const issued = await issueKey(userId, "founding-200", ctx.cookie, true);
    let keyHint = issued ? `${issued.prefix}...${issued.last_four}` : null;
    if (!issued) {
      const {
        data: active,
        error,
        status: checked,
      } = await supabaseAdmin
        .from("api_keys")
        .select("prefix, last_four")
        .eq("user_id", userId)
        .is("revoked_at", null)
        .limit(1);
      const k = checked === 200 && !error && active?.length === 1 ? active[0] : null;
      keyHint = k ? `${k.prefix}...${k.last_four}` : null;
    }
    // A8: only when Krish has chosen automatic capped trials for sign-ups (FOUNDING_AUTO_TRIAL),
    // a new key comes with the default trial. Otherwise it is a Free key and a trial is his
    // click on the Trials tab. A second grant is refused by the database, so this is safe to
    // reach twice.
    const { autoTrialEnabled, trialFuseCents, TRIAL_DEFAULTS } = await import("@/lib/api/trial");
    const trialExpected = Boolean(issued) && autoTrialEnabled(process.env);
    if (trialExpected) {
      try {
        const { measuredTrialCost } =
          await import("@/integrations/supabase/trial-measurement.server");
        const sample = await measuredTrialCost();
        const { touchFromCookie } = await import("@/lib/api/attribution");
        const { error: grantError } = await supabaseAdmin.rpc("grant_trial", {
          _account_id: userId,
          _allowance: TRIAL_DEFAULTS.allowance,
          _days: TRIAL_DEFAULTS.days,
          _cost_fuse_cents: trialFuseCents(TRIAL_DEFAULTS.allowance, sample),
          _invitation_id: touchFromCookie(ctx.cookie, new Date())?.invitation_id ?? null,
          _granted_by: null,
        });
        if (grantError) console.error("[founding] automatic trial not granted", grantError.code);
      } catch {
        console.error("[founding] automatic trial could not be confirmed");
      }
    }
    // An interrupted grant can already have committed. Read the same live
    // entitlement as the API. Preserve the one-time key if this lookup fails.
    const current = await entitlementCheck(userId).catch(() => null);
    const access = current
      ? {
          plan: current.plan_id,
          included: current.included_calls,
          used: current.used_billable,
          allowed: current.allowed,
        }
      : null;
    return {
      ok: true,
      key: issued?.key ?? null,
      keyId: issued?.keyId ?? null,
      keyHint,
      access,
      trialUnconfirmed: trialExpected && current?.plan_id !== "trial",
      trusted,
      input: { kind: input.kind, value: input.value },
      report,
      // A call is offered only to a fit entrant, and only by reply to a role address.
      contact: trusted ? contactFrom(process.env) : null,
    };
  });
