import { useEffect, useState } from "react";
import { browserClient, isSignInReturn } from "@/integrations/supabase/client";
import {
  finishSignOut,
  rememberSignOut,
  signOutKey,
  signOutState,
  type SignOutState,
} from "@/integrations/supabase/sign-out";

type Phase = SignOutState | "waiting" | "done";

export function useSignOut() {
  const [leaving, setLeaving] = useState<Phase>(null);

  function signOut() {
    rememberSignOut("pending");
    setLeaving("pending");
  }

  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key !== signOutKey) return;
      // Observe the initiating tab. A refusal must not trigger an automatic
      // second attempt from a sibling whose storage view is one event behind.
      const state = signOutState();
      setLeaving(state === "pending" ? "waiting" : (state ?? "done"));
    }
    window.addEventListener("storage", changed);
    setLeaving(signOutState());
    return () => window.removeEventListener("storage", changed);
  }, []);

  useEffect(() => {
    if (leaving === "done") {
      // Start a clean document, including in browsers without BroadcastChannel.
      if (isSignInReturn() || !window.location.pathname.startsWith("/dashboard"))
        window.location.reload();
      else window.location.replace("/");
    }
    if (leaving === "waiting") {
      // Take over an abandoned request after the original deadline.
      const timer = window.setTimeout(() => setLeaving(signOutState() ?? "done"), 10_000);
      return () => window.clearTimeout(timer);
    }
    if (leaving !== "pending") return;
    const page = new AbortController();
    window.addEventListener("pagehide", () => page.abort(), { signal: page.signal });
    void finishSignOut(async () => {
      const { auth } = await browserClient();
      const { error } = await auth.signOut();
      if (error) throw error;
    }, page.signal).then(
      (state) => {
        if (!page.signal.aborted) setLeaving(state ?? "done");
      },
      () => {
        if (!page.signal.aborted) setLeaving("retry");
      },
    );
    return () => page.abort();
  }, [leaving]);

  return { leaving, signOut };
}
