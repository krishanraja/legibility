// Supabase's per-request db.timeout stops when the headers arrive. Keep the
// signal on the response stream too. The caller may set a tighter deadline.
export async function databaseFetch(input: RequestInfo | URL, init?: RequestInit) {
  const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  const deadline = AbortSignal.timeout(5_000);
  const signal = caller ? AbortSignal.any([caller, deadline]) : deadline;
  try {
    return await fetch(input, { ...init, signal });
  } catch (error) {
    // PostgREST retries generic network errors, including TimeoutError.
    // Preserve its cancellation semantics instead of starting a new timer.
    if (signal.aborted) throw new DOMException("Database request cancelled.", "AbortError");
    throw error;
  }
}
