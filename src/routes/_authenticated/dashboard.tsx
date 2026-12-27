import { createFileRoute, Link, Navigate, Outlet } from "@tanstack/react-router";
import { useCallback } from "react";
import { useDashboardRead } from "@/hooks/use-dashboard-read";
import { browserClient } from "@/integrations/supabase/client";
import wordmark from "@/assets/legibility-wordmark-black.png";
import { Mark } from "@/components/site/Mark";
import { buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardLayout,
});

function DashboardLayout() {
  const { user, signOut, loading } = useAuth();
  const verified = Route.useRouteContext().user;
  if (loading) return <p role="status">Checking your session…</p>;
  if (!user || user.id !== verified?.id) return <Navigate to="/" replace />;
  const address = verified.email;
  const domainStart = address?.lastIndexOf("@");
  return (
    <div key={user.id} className="account-shell min-h-screen bg-background text-foreground">
      <header className="border-b-[3px] border-ink">
        <div className="account-bar wrap">
          <Link to="/" className="site-brand">
            <Mark />
            <img src={wordmark} width={574} height={166} alt="legibility" />
            <span className="account-location text-muted-foreground">/ dashboard</span>
          </Link>
          {address && (
            <p className="account-holder text-muted-foreground">
              <span className="sr-only">Signed in as </span>
              <bdi className="account-email" dir="ltr">
                {address.slice(0, domainStart)}
                <wbr />
                {address.slice(domainStart)}
              </bdi>
            </p>
          )}
          <button
            onClick={signOut}
            className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}
          >
            Sign out
          </button>
        </div>
      </header>
      <div className="account-layout wrap grid gap-5 py-6 lg:gap-14 lg:py-12">
        <DashboardNav owner={verified.id} />
        <main id="main-content" className="min-w-0 [overflow-wrap:anywhere]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

// Navigation is only a hint. The server verifies every administrative read
// and change. A role outage leaves the labelled links available for recovery.
function DashboardNav({ owner }: { owner: string }) {
  const read = useCallback(
    async ({ signal }: { signal: AbortSignal }) => {
      const client = await browserClient();
      const { data, error, count, status } = await client
        .from("user_roles")
        .select("role", { count: "exact" })
        .eq("user_id", owner)
        .eq("role", "admin")
        .limit(1)
        .retry(false)
        .abortSignal(signal);
      if (
        status !== 200 ||
        error ||
        !Array.isArray(data) ||
        data.length !== count ||
        data.some((r) => r?.role !== "admin")
      )
        return null;
      return data[0]?.role === "admin";
    },
    [owner],
  );
  const { data: admin, loading } = useDashboardRead(read);
  const destinations = [
    { to: "/dashboard", label: "Your sites" },
    { to: "/dashboard/keys", label: "API keys" },
    { to: "/dashboard/usage", label: "Usage" },
    { to: "/dashboard/billing", label: "Billing" },
    { to: "/dashboard/webhooks", label: "Webhooks (planned)" },
    ...(!loading && admin !== false
      ? ([
          { to: "/dashboard/metrics", label: "Metrics (admin)" },
          { to: "/dashboard/waitlist", label: "Waitlist (admin)" },
        ] as const)
      : []),
  ] as const;
  return (
    <nav aria-label="Dashboard" className="flex min-w-0 flex-wrap gap-x-5">
      {destinations.map((i) => (
        <Link
          key={i.to}
          to={i.to}
          activeOptions={{ exact: i.to === "/dashboard" }}
          activeProps={{
            className: "flex min-h-11 items-center font-bold underline",
          }}
          inactiveProps={{
            className: "flex min-h-11 items-center underline",
          }}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
