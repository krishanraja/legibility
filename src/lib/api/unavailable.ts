// "We could not check" is a different answer from "no".
//
// A database error while looking up a key or a quota used to come back as an unknown key (401)
// or a used-up quota (402), which tells a paying customer something false and tells an agent to
// stop. Both lookups throw LookupUnavailable instead, and every route turns it into a 503 with
// retry-after. The call is still refused, so nothing runs unmetered while the database is down.

export const RETRY_AFTER_SECONDS = 5;

export const UNAVAILABLE_MESSAGE =
  "We could not check your key or your plan just now. Nothing was read or charged. Try again shortly.";

export class LookupUnavailable extends Error {
  constructor(what: string, code: string | undefined) {
    super(`${what} lookup failed (${code || "no answer"})`);
    this.name = "LookupUnavailable";
  }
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
