// Making and keeping seals. A page seal is stamped by the outside clock before the person sees
// "sealed". A read's seal is kept at once and stamped once a day in one list, so a product read
// never waits for a clock.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { APP_ORIGIN } from "@/config/product";
import { validateApiKey } from "@/integrations/supabase/api-keys.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { firstProductToken } from "./attribution";
import { requestJson } from "./bounded-json";
import { stampText, type Stamp } from "./outside-clock";
import { createLimiter } from "./rate-limit";
import { fingerprint, pageStatement, readStatement, sealRequest } from "./seal";
import { parseStatement, type Statement } from "./seal-statement";
import { isOn } from "./switches";
import { confirmedLookup } from "./unavailable";
import type { WorkerEnvelope } from "./worker-result";

/** A person presses the button. Nobody presses it thirty times a minute. */
const perMinute = createLimiter(30, 60_000);
/** Each seal is kept for good, so one account can make this many in a day. */
const SEALS_A_DAY = 200;
const newId = () => randomBytes(16).toString("base64url");
export const receiptUrl = (id: string) => `${APP_ORIGIN}/receipt/${id}`;

function json(body: unknown, status: number, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { ...headers, "cache-control": "no-store" } });
}

const ownRows = z.array(z.object({ account_id: z.guid() })).max(1);
/** While the switch is off, only Legibility's own accounts can seal a page. */
async function maySeal(userId: string): Promise<boolean> {
  if (isOn("seals")) return true;
  const rows = await confirmedLookup(
    "own account",
    () => supabaseAdmin.from("internal_accounts").select("account_id").eq("account_id", userId),
    ownRows,
  );
  return rows.length === 1;
}

/** POST /api/v1/seal_page. The browser button sends fingerprints and prices, never the page. */
export async function handleSealPage(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization");
  const principal = await validateApiKey(
    auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null,
    { client: firstProductToken(request.headers.get("user-agent")) },
  );
  if (!principal)
    return json(
      { error: "unauthorized", message: "Provide a valid lgk_ API key as a Bearer token." },
      401,
    );
  if (!(await maySeal(principal.userId)))
    return json({ error: "not_open", message: "Sealing a page is not open to accounts yet." }, 403);
  const wait = perMinute.take(principal.userId);
  if (wait)
    return json(
      { error: "rate_limited", message: "Too many pages at once. Try again shortly." },
      429,
      { "retry-after": String(wait.seconds) },
    );
  let raw: unknown;
  try {
    raw = await requestJson(request);
  } catch {
    return json({ error: "invalid_json", message: "Send one JSON object." }, 400);
  }
  const parsed = sealRequest.safeParse(raw);
  if (!parsed.success)
    return json(
      {
        error: "invalid_request",
        message:
          "This page can’t be sealed. It needs a public web address, with no sign-in details or email address in it.",
      },
      422,
    );

  const today = await supabaseAdmin
    .from("page_seals")
    .select("id", { count: "exact", head: true })
    .eq("user_id", principal.userId)
    .eq("kind", "page")
    .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if (today.error || today.count === null)
    return json({ error: "not_kept", message: "We could not keep the seal. Try again." }, 503, {
      "retry-after": "5",
    });
  if (today.count >= SEALS_A_DAY)
    return json(
      {
        error: "rate_limited",
        message: `You have sealed ${SEALS_A_DAY} pages in the last day, which is the most for one account. Try again tomorrow.`,
      },
      429,
      { "retry-after": "3600" },
    );

  const id = newId();
  const statement = pageStatement(id, parsed.data, new Date());
  let stamp: Stamp;
  try {
    stamp = await stampText(statement);
  } catch (error) {
    console.error("[seal] clock", error instanceof Error ? error.message : "failed");
    return json(
      {
        error: "clock_unavailable",
        message: "The outside clock did not answer, so nothing was sealed. Try again.",
      },
      503,
      { "retry-after": "10" },
    );
  }
  const sha256 = fingerprint(statement);
  const { error, status } = await supabaseAdmin.from("page_seals").insert({
    id,
    kind: "page",
    user_id: principal.userId,
    page: parsed.data.page,
    statement,
    sha256,
    stamp: stamp.reply,
    stamped_at: stamp.at,
  });
  if (error || status !== 201) {
    console.error("[seal] store", error?.code ?? status);
    return json({ error: "not_kept", message: "We could not keep the seal. Try again." }, 503, {
      "retry-after": "5",
    });
  }
  return json(
    { id, url: receiptUrl(id), sealed_at: stamp.at, sha256, statement, stamp: stamp.reply },
    200,
  );
}

export type ReadReceipt = { id: string; url: string; sha256: string; statement: string };

/** The receipt for a product read, or null. A read is never held up or refused for its receipt. */
export async function sealRead(
  envelope: WorkerEnvelope,
  userId: string | null,
): Promise<ReadReceipt | null> {
  if (!isOn("readReceipts")) return null;
  const id = newId();
  const made = readStatement(id, envelope);
  if (!made) return null;
  const sha256 = fingerprint(made.statement);
  try {
    const { error, status } = await supabaseAdmin
      .from("page_seals")
      .insert({ id, kind: "read", user_id: userId, sha256, ...made })
      .abortSignal(AbortSignal.timeout(500));
    if (error || status !== 201) throw new Error(error?.code ?? String(status));
  } catch (error) {
    console.error("[seal] read receipt", (error as Error).message);
    return null;
  }
  return { id, url: receiptUrl(id), sha256, statement: made.statement };
}

/** Puts every read seal still waiting under one outside stamp. Says how many it covered. */
export async function coverReads(): Promise<number> {
  const open = await supabaseAdmin.rpc("open_seal_list");
  if (open.error) throw new Error("The waiting seals could not be listed.");
  if (!open.data) return 0;
  const stamp = await stampText(open.data);
  const closed = await supabaseAdmin.rpc("close_seal_list", {
    _list: open.data,
    _stamp: stamp.reply,
    _stamped_at: stamp.at,
  });
  if (closed.error) throw new Error("The stamped list could not be kept.");
  return closed.data;
}

const sealRow = z
  .array(
    z.object({
      id: z.string(),
      statement: z.string(),
      sha256: z.string(),
      stamp: z.string().nullable(),
      stamped_at: z.string().nullable(),
      seal_lists: z
        .object({ list: z.string(), stamp: z.string(), stamped_at: z.string() })
        .nullable(),
    }),
  )
  .max(1);
export type Receipt = {
  id: string;
  statement: string;
  sha256: string;
  says: Statement;
  /** What the outside clock signed: the statement itself, or a list with its fingerprint in it. */
  stamp: { reply: string; at: string; list: string | null } | null;
};

export async function getReceipt(id: string): Promise<Receipt | null> {
  if (!/^[A-Za-z0-9_-]{22}$/.test(id)) return null;
  const [row] = await confirmedLookup(
    "receipt",
    () =>
      supabaseAdmin
        .from("page_seals")
        .select("id,statement,sha256,stamp,stamped_at,seal_lists(list,stamp,stamped_at)")
        .eq("id", id),
    sealRow,
  );
  if (!row) return null;
  const list = row.seal_lists;
  return {
    id: row.id,
    statement: row.statement,
    sha256: row.sha256,
    says: parseStatement(row.statement),
    stamp: list
      ? { reply: list.stamp, at: list.stamped_at, list: list.list }
      : row.stamp && row.stamped_at
        ? { reply: row.stamp, at: row.stamped_at, list: null }
        : null,
  };
}
