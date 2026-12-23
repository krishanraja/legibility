import type { CheckRow } from "@/lib/api/check-history";
import {
  createContext,
  createRef,
  useContext,
  useEffect,
  useMemo,
  useState,
  type RefObject,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import type { Session, User } from "@supabase/supabase-js";
import { browserClient, mayHaveSession } from "@/integrations/supabase/client";
import { signOutState } from "@/integrations/supabase/sign-out";
import { useSignOut } from "@/hooks/use-sign-out";
import { revealFeedback } from "@/lib/reveal-feedback";
import { startMeasurement } from "@/lib/measurement";
import { reportSignUp } from "@/lib/attribution-client";

type AuthCtx = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  nextCheck: RefObject<CheckRow | null> | null;
  signOut: () => void;
};

const Ctx = createContext<AuthCtx>({
  user: null,
  session: null,
  loading: true,
  nextCheck: null,
  signOut: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const { leaving, signOut } = useSignOut();
  // One tab, one signed-in account. A saved site can cross a route change
  // without ever entering the URL, browser history or persistent storage.
  const owner = session?.user.id;
  const nextCheck = useMemo(() => (owner ? createRef<CheckRow>() : null), [owner]);

  useEffect(() => {
    let disposed = false;
    let listening = false;
    let stop: (() => void) | undefined;

    async function subscribe() {
      if (disposed || listening || signOutState()) return;
      if (!mayHaveSession()) {
        setLoading(false);
        return;
      }
      listening = true;
      try {
        const { auth } = await browserClient();
        if (disposed) return;

        // The SDK starts with INITIAL_SESSION, then observes refreshes
        // and cross-tab changes. Only the server verifies access.
        const { data } = auth.onAuthStateChange((event, next) => {
          if (disposed) return;
          setSession(next);
          setLoading(false);
          // Defer the server call until the client releases its auth lock.
          // The server recognises a first verified session just once.
          if (event === "SIGNED_IN" && next && !signOutState())
            setTimeout(() => {
              startMeasurement();
              void reportSignUp();
            }, 0);
        });
        stop = () => data.subscription.unsubscribe();
      } catch {
        listening = false;
        if (!disposed) setLoading(false);
      }
    }

    // An anonymous visitor can open their magic link in a second tab.
    window.addEventListener("storage", subscribe);
    void subscribe();
    return () => {
      disposed = true;
      window.removeEventListener("storage", subscribe);
      stop?.();
    };
  }, []);

  // Back can restore the entire document before cross-tab messages arrive.
  // Remove account content synchronously before the browser freezes it, then
  // verify again on return. Ordinary anonymous pages keep their history.
  const [frozen, setFrozen] = useState(false);
  const sensitive = !!session || !!leaving || frozen;
  useEffect(() => {
    if (!sensitive) return;
    function hide(event: PageTransitionEvent) {
      if (event.persisted) flushSync(() => setFrozen(true));
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, [sensitive]);
  if (frozen) return <p role="status">Checking your session…</p>;

  // Unmount account data, one-time secrets and in-flight checkout controls
  // in every tab before waiting for the network.
  if (leaving)
    return (
      <main id="main-content" className="mx-auto max-w-xl px-6 py-16">
        {leaving !== "retry" ? (
          <p role="status" className="font-display text-4xl">
            Signing out…
          </p>
        ) : (
          <>
            <h1 className="font-display text-4xl">We couldn’t confirm sign-out.</h1>
            <p
              role="alert"
              tabIndex={-1}
              ref={revealFeedback}
              className="mt-4 text-muted-foreground"
            >
              Assume you’re still signed in. Your account details are hidden. Check your connection
              and try again.
            </p>
            <button
              type="button"
              className="mt-6 min-h-11 rounded-sm bg-signal px-4 text-background"
              onClick={signOut}
            >
              Sign out
            </button>
          </>
        )}
      </main>
    );

  return (
    <Ctx.Provider
      value={{
        user: session?.user ?? null,
        session,
        nextCheck,
        loading,
        signOut,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
