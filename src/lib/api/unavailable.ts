// "We could not check" is a different answer from "no".
//
// A database error while looking up a key or a quota used to come back as an unknown key (401)
// or a used-up quota (402), which tells a paying customer something false and tells an agent to
// stop. Both lookups throw LookupUnavailable instead, and every route turns it into a 503 with
// retry-after. The call is still refused, so nothing runs unmetered while the database is down.

import type { ZodType } from "zod";

export const RETRY_AFTER_SECONDS = 5;

export const UNAVAILABLE_MESSAGE =
  "We could not verify access. This attempt made no new read or charge. An earlier call may have counted. Reuse its Idempotency-Key or check usage before starting another read.";

export class LookupUnavailable extends Error {
  constructor(what: string, code: string | undefined) {
    super(`${what} lookup failed (${code || "no answer"})`);
    this.name = "LookupUnavailable";
  }
}

type LookupReply = {
  status: number;
  data: unknown;
  error: { code?: string } | null;
};

// Supabase normally resolves failed queries with an error field. A thrown
// transport failure, an incomplete row and a 202 still awaiting confirmation
// all mean the caller needs to wait. Keep that boundary around the query
// itself so bugs in the rest of the handler still surface.
export async function confirmedLookup<T>(
  what: string,
  query: () => PromiseLike<LookupReply>,
  schema: ZodType<T>,
): Promise<T> {
  let response: LookupReply;
  try {
    response = await query();
  } catch {
    throw new LookupUnavailable(what, undefined);
  }
  const result = schema.safeParse(response?.data);
  if (response?.status !== 200 || response.error !== null || !result.success) {
    const code = response?.error?.code;
    throw new LookupUnavailable(
      what,
      typeof code === "string" && /^[A-Za-z0-9_]{1,24}$/.test(code) ? code : undefined,
    );
  }
  return result.data;
}

type Handler = (ctx: { request: Request }) => Promise<Response>;

/** The 503 a REST route sends when a lookup failed. */
export function unavailableResponse(): Response {
  return new Response(
    JSON.stringify({ error: "temporarily_unavailable", message: UNAVAILABLE_MESSAGE }),
    {
      status: 503,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "retry-after": String(RETRY_AFTER_SECONDS),
      },
    },
  );
}

/** Wrap a REST handler so a failed lookup is a 503. Any other error still surfaces. */
export function orUnavailable(handler: Handler): Handler {
  return async (ctx) => {
    try {
      return await handler(ctx);
    } catch (e) {
      if (!(e instanceof LookupUnavailable)) throw e;
      console.error("[lookup]", e.message);
      return unavailableResponse();
    }
  };
}
