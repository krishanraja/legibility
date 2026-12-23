import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { sessionFetch, signOutState } from "./sign-out";

// One browser client for sign-in, server functions and dashboard queries.
// Keep the SDK out of anonymous page loads. Supabase still owns all session
// parsing, refresh, validation and cross-tab sign-out.
let client: Promise<SupabaseClient<Database>> | undefined;

function baseUrl() {
  return import.meta.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
}

// Keep existing sessions when loading the SDK on demand. This is the
// storage key used by supabase-js, passed explicitly below as well.
function storageKey() {
  return `sb-${new URL(baseUrl()).hostname.split(".")[0]}-auth-token`;
}

export function isSignInReturn() {
  const url = new URL(window.location.href);
  return new URLSearchParams(url.hash.slice(1)).has("access_token") || url.searchParams.has("code");
}

export function mayHaveSession(): boolean {
  if (typeof window === "undefined" || signOutState()) return false;
  if (client || isSignInReturn()) return true;
  try {
    return window.localStorage.getItem(storageKey()) !== null;
  } catch {
    // Restricted storage must not prevent public checks.
    return false;
  }
}

async function initialise() {
  const url = baseUrl();
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Account access is not configured.");
  const { createClient } = await import("@supabase/supabase-js");
  return createClient<Database>(url, key, {
    global: { fetch: sessionFetch },
    auth: {
      // The SDK checks whether storage works and can fall back to memory.
      storageKey: storageKey(),
      persistSession: true,
      autoRefreshToken: true,
      // Finish an earlier sign-out before consuming a new link in this tab.
      ...(signOutState() ? { detectSessionInUrl: false } : {}),
    },
  });
}

export function browserClient() {
  return (client ??= initialise().catch((error) => {
    client = undefined;
    throw error;
  }));
}

// The generated global middleware calls this on all server functions,
// including the public index and the run-before-signup form.
export const supabase = {
  auth: {
    async getSession() {
      if (!mayHaveSession()) return { data: { session: null }, error: null };
      return (await browserClient()).auth.getSession();
    },
  },
};
