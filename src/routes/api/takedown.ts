import { createFileRoute } from "@tanstack/react-router";
import { randomUUID } from "node:crypto";
import { createLimiter, limitPublicRequest } from "@/lib/api/rate-limit";
import { requestJson } from "@/lib/api/bounded-json";
import { takedown, takedownErrors } from "@/lib/api/takedown";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const limiter = createLimiter(3, 60_000);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function unavailable() {
  return json(
    {
      error: "storage_failed",
      message: "We could not confirm your request. Try again with the same details.",
    },
    503,
  );
}

export const Route = createFileRoute("/api/takedown")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const limited = limitPublicRequest(limiter, request);
        if (limited) return limited;
        let payload: unknown;
        try {
          payload = await requestJson(request);
        } catch (error) {
          return json({ error: "bad_request" }, error instanceof RangeError ? 413 : 400);
        }
        const parsed = takedown.safeParse(payload);
        if (!parsed.success) {
          const field = parsed.error.issues[0].path[0] as keyof typeof takedownErrors;
          if (!field || field === "request_id") return json({ error: "bad_request" }, 400);
          return json({ error: `bad_${field}`, message: takedownErrors[field] }, 422);
        }

        // The primary key already supplies atomic uniqueness. A retry after
        // a lost response must have the same ID *and* the same submission.
        // Never upsert, which could reopen a resolved case or replace notes.
        const { request_id, ...details } = parsed.data;
        const id = request_id ?? randomUUID();
        try {
          const saved = await supabaseAdmin
            .from("takedown_requests")
            .insert({ id, ...details })
            .select("id")
            .abortSignal(AbortSignal.timeout(5000))
            .single();
          if (saved.error?.code === "23505") {
            const existing = await supabaseAdmin
              .from("takedown_requests")
              .select("email,url,reason")
              .eq("id", id)
              .abortSignal(AbortSignal.timeout(5000))
              .single();
            if (existing.status !== 200 || existing.error || !existing.data) return unavailable();
            const prior = existing.data;
            if (
              prior.email !== details.email ||
              prior.url !== details.url ||
              prior.reason !== details.reason
            )
              return json({ error: "conflict" }, 409);
          } else if (saved.status !== 201 || saved.error || saved.data?.id !== id)
            return unavailable();
          return json({ ok: true, request_id: id });
        } catch {
          return unavailable();
        }
      },
    },
  },
});
