// One sealed capture of a public shop page. The page is fetched under our real name, robots.txt
// is read first, the statement is stamped by the outside clock, and the row is never changed.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { APP_ORIGIN } from "@/config/product";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { captureFacts } from "./capture-facts";
import {
  captureHash,
  captureStatement,
  parseCapture,
  type CaptureKind,
  type CaptureSource,
} from "./capture-statement";
import { stampText } from "./outside-clock";
import { pageKey } from "./page-key";
import { isPublicPage, publicReference } from "./public-reference";
import { fingerprint } from "./seal";
import { confirmedLookup } from "./unavailable";
import { workerConfig } from "./product-read.server";
import {
  IncompletePageError,
  readPermittedPage,
  RobotsDisallowedError,
  RobotsUnavailableError,
} from "./permitted-page";
import { NotPublicError } from "./public-fetch";

const newId = () => randomBytes(16).toString("base64url");
export const evidenceUrl = (id: string) => `${APP_ORIGIN}/evidence/${id}`;

export type CaptureResult =
  | {
      ok: true;
      id: string;
      url: string;
      sha256: string;
      stamped_at: string;
      facts: ReturnType<typeof captureFacts>;
      robots: { allowed: boolean | null; detail: string };
    }
  | {
      ok: false;
      error: string;
      message: string;
      /** What the page showed, when it was read and only the signing or the keeping failed. */
      read?: Pick<Extract<CaptureResult, { ok: true }>, "facts" | "robots">;
    };

const stored = z
  .array(
    z.object({
      id: z.string(),
      statement: z.string(),
      sha256: z.string(),
      stamp: z.string(),
      stamped_at: z.string(),
    }),
  )
  .max(1);

function shopOf(page: string) {
  return new URL(page).hostname.replace(/^www\./, "");
}

function kindOf(page: string, given?: CaptureKind): CaptureKind {
  if (given) return given;
  const path = new URL(page).pathname.toLowerCase();
  if (/return|refund/.test(path)) return "returns";
  if (/ship|deliver/.test(path)) return "delivery";
  if (/term|condition|policy/.test(path)) return "terms";
  if (path === "/") return "homepage";
  return "product";
}

async function workerHint(page: string) {
  const config = workerConfig();
  if (!config) return null;
  try {
    const response = await fetch(config.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ url: page }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { used: true, title: null, price: null };
    }
    const body = (await response.json()) as {
      product?: { title?: string; price?: { low?: number; currency?: string } | null };
    };
    const price = body.product?.price;
    return {
      used: true,
      title: body.product?.title ?? null,
      price:
        price?.low != null ? `${price.low}${price.currency ? ` ${price.currency}` : ""}` : null,
    };
  } catch {
    return { used: true, title: null, price: null };
  }
}

function robotsDetail(error: unknown): { allowed: boolean | null; detail: string } {
  if (error instanceof RobotsDisallowedError)
    return {
      allowed: false,
      detail: "robots.txt asks machines to skip this page. We stopped before requesting it.",
    };
  if (error instanceof RobotsUnavailableError)
    return {
      allowed: null,
      detail: "We could not read robots.txt, so we stopped before reading the page.",
    };
  return { allowed: null, detail: "The page could not be read." };
}

/** Fetch, compare, stamp and keep one page. */
export async function sealCapture(
  rawUrl: string,
  source: CaptureSource,
  pageKind?: CaptureKind,
): Promise<CaptureResult> {
  if (!isPublicPage(rawUrl))
    return { ok: false, error: "bad_url", message: "Send one public web address." };
  const page = publicReference(rawUrl);
  let body: string;
  let observed = page;
  try {
    const read = await readPermittedPage(page, {
      signal: AbortSignal.timeout(12_000),
      headers: { accept: "text/html,application/xhtml+xml" },
    });
    // An error page or a robot check is not what the shop shows a buyer, and a record is for good.
    if (read.status !== 200)
      return {
        ok: false,
        error: "unread",
        message: `The site answered ${read.status}, so we did not keep a record. The page may be missing, or the shop may turn programs away.`,
      };
    body = read.body;
    observed = publicReference(read.url);
  } catch (error) {
    if (error instanceof NotPublicError)
      return {
        ok: false,
        error: "not_public",
        message: "That address is not on the public internet.",
      };
    if (error instanceof IncompletePageError)
      return {
        ok: false,
        error: "unread",
        message: `We could not read a complete page: ${error.message}.`,
      };
    const robots = robotsDetail(error);
    return { ok: false, error: "unread", message: robots.detail };
  }

  const facts = captureFacts(body);
  const robots = {
    allowed: true as boolean | null,
    detail: "robots.txt allowed this read, or the shop has no robots.txt file.",
  };
  const id = newId();
  const statement = captureStatement({
    id,
    page: observed,
    shop: shopOf(observed),
    page_kind: kindOf(observed, pageKind),
    source,
    read_at: new Date().toISOString(),
    page_sha256: fingerprint(body),
    seen: facts.seen,
    agent: facts.agent,
    robots,
    worker: await workerHint(observed),
  });
  let stamp;
  try {
    stamp = await stampText(statement);
  } catch {
    return {
      ok: false,
      error: "clock_unavailable",
      message: "The outside clock did not answer, so nothing was sealed. Try again.",
      read: { facts, robots },
    };
  }
  const sha256 = captureHash(statement);
  const { error, status } = await supabaseAdmin.from("shop_captures").insert({
    id,
    page: pageKey(observed),
    shop: shopOf(observed),
    kind: kindOf(observed, pageKind),
    statement,
    sha256,
    page_sha256: fingerprint(body),
    stamp: stamp.reply,
    stamped_at: stamp.at,
    source,
  });
  if (error || status !== 201)
    return {
      ok: false,
      error: "not_kept",
      message: "We could not keep the seal. Try again.",
      read: { facts, robots },
    };
  return {
    ok: true,
    id,
    url: evidenceUrl(id),
    sha256,
    stamped_at: stamp.at,
    facts,
    robots,
  };
}

export async function getCapture(id: string) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(id)) return null;
  const [row] = await confirmedLookup(
    "capture",
    () =>
      supabaseAdmin
        .from("shop_captures")
        .select("id,statement,sha256,stamp,stamped_at")
        .eq("id", id),
    stored,
  );
  if (!row) return null;
  parseCapture(row.statement);
  return row;
}
