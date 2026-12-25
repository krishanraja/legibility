import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { signInDestination } from "@/components/auth/destination";
import { AuthModal } from "@/components/auth/AuthModal";
import { browserClient } from "@/integrations/supabase/client";
import { signOutState } from "@/integrations/supabase/sign-out";
import { buttonVariants } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (signOutState()) return { user: null, problem: "leaving" as const };
    // Keep provider error strings, tokens and submitted addresses out of the UI.
    const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(location.searchStr);
    if (
      hash.has("error") ||
      hash.has("error_code") ||
      query.has("error") ||
      query.has("error_code")
    )
      return {
        user: null,
        problem: "link" as const,
        destination: signInDestination(location.pathname, query),
      };
    const supabase = await browserClient();
    const { data, error } = await supabase.auth.getUser();
    if (error && (error.status === 0 || (error.status ?? 0) >= 500 || error.status === 429))
      return { user: null, problem: "offline" as const };
    if (error || !data.user) throw redirect({ to: "/", replace: true });
    return { user: data.user, problem: null };
  },
  component: SessionGuard,
});

function SessionGuard() {
  const route = Route.useRouteContext();
  const { problem } = route;
  const [open, setOpen] = useState(false);
  const router = useRouter();
  if (!problem) return <Outlet />;
  if (problem === "leaving") return <p role="status">Signing out…</p>;
  return (
    <main id="main-content" className="wrap band">
      <h1 className="max-w-[16em]">
        {problem === "link"
          ? "This sign-in link no longer works."
          : "We could not verify your session."}
      </h1>
      <p role="alert" className="lede mt-5 max-w-[34em]">
        {problem === "link"
          ? "Request a fresh link and open the latest email."
          : "Check your connection and try again. Your account details are hidden."}
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-6">
        <button
          className={buttonVariants()}
          onClick={() => (problem === "link" ? setOpen(true) : void router.invalidate())}
        >
          {problem === "link" ? "Request a new link" : "Try again"}
        </button>
        <Link to="/" className="font-semibold underline">
          Go home
        </Link>
      </div>
      <AuthModal
        destination={route.problem === "link" ? route.destination : "dashboard"}
        open={open}
        onOpenChange={setOpen}
      />
    </main>
  );
}
