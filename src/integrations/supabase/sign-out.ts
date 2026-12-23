// Signing out involves a remote request. Until the SDK confirms removal,
// a reload can still recover the old session. Record the intent before the
// first await. No user, token, redirect or account data goes in the marker.
export type SignOutState = "pending" | "retry" | null;
export const signOutKey = "legibility:sign-out";

let memory: SignOutState = null;

export function signOutState(): SignOutState {
  if (typeof window === "undefined") return null;
  if (memory) return memory;
  try {
    const saved = window.localStorage.getItem(signOutKey);
    return saved === "pending" || saved === "retry" ? saved : null;
  } catch {
    return null;
  }
}

export function rememberSignOut(next: SignOutState) {
  try {
    if (next) window.localStorage.setItem(signOutKey, next);
    else window.localStorage.removeItem(signOutKey);
    memory = null;
  } catch {
    // As with SDK sessions, restricted storage can limit us to this page.
    memory = next;
  }
}

// When available, serialize recovery across tabs. A replacement document
// rechecks the marker after acquiring the lock, since another tab may have
// finished in the meantime. A refusal needs a click.
export async function finishSignOut(revoke: () => Promise<void>, page?: AbortSignal) {
  async function finish() {
    if (page?.aborted || signOutState() !== "pending") return;
    try {
      await revoke();
      rememberSignOut(null);
    } catch {
      // Chromium can reject the response between pagehide listeners, even
      // with keepalive. Let the event finish before recording a refusal.
      if (page && !page.aborted) await new Promise((resolve) => setTimeout(resolve, 0));
      if (!page?.aborted) rememberSignOut("retry");
    }
  }
  try {
    if (navigator.locks) await navigator.locks.request(signOutKey, finish);
    else await finish();
  } catch (error) {
    // Some privacy modes expose the API but deny permission to use it.
    if (!(error instanceof DOMException && error.name === "SecurityError")) throw error;
    await finish();
  }
  return signOutState();
}

// A navigation should not itself cancel the small SDK logout POST. Give
// the provider a bounded chance to respond, then offer an explicit retry.
export function sessionFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : null;
  const method = init?.method ?? request?.method;
  if (
    method !== "POST" ||
    !new URL(request?.url ?? String(input)).pathname.endsWith("/auth/v1/logout")
  )
    return fetch(input, init);
  const caller = init?.signal ?? request?.signal;
  const deadline = AbortSignal.timeout(8_000);
  const signal = caller ? AbortSignal.any([caller, deadline]) : deadline;
  return fetch(input, { ...init, signal, keepalive: true });
}
