import { createFileRoute, Link, Navigate, Outlet } from "@tanstack/react-router";
import { useCallback } from "react";
import { useDashboardRead } from "@/hooks/use-dashboard-read";
import { browserClient } from "@/integrations/supabase/client";
import wordmark from "@/assets/legibility-wordmark-site.png";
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
      <header className="border-b border-hairline">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-[min(1.5rem,5vw)] py-4 font-mono text-xs">
          <Link to="/" className="flex min-h-11 max-w-full shrink-0 items-center gap-2">
            <img
              src={wordmark}
              width={574}
              height={166}
              alt="legibility"
              className="h-auto w-[min(6.5rem,32vw)]"
            />
            <span className="account-location ml-2 text-muted-foreground">/ dashboard</span>
          </Link>
          {address && (
            <p className="account-holder text-sm text-muted-foreground">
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
            className="min-h-11 max-w-full shrink-0 rounded-sm border border-hairline px-3 py-1.5 text-foreground hover:border-signal"
          >
            sign out
          </button>
        </div>
      </header>
      <div className="account-layout mx-auto grid max-w-[1280px] gap-5 px-[min(1.5rem,6vw)] py-5 lg:gap-10 lg:py-10">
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
    { to: "/dashboard", label: "Overview" },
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
    <nav aria-label="Dashboard" className="flex min-w-0 flex-wrap gap-1 font-mono text-sm">
      {destinations.map((i) => (
        <Link
          key={i.to}
          to={i.to}
          activeOptions={{ exact: i.to === "/dashboard" }}
          activeProps={{
            className:
              "flex items-center min-h-11 rounded-sm bg-surface px-2 py-2 font-medium text-signal underline underline-offset-4 lg:px-3",
          }}
          inactiveProps={{
            className:
              "flex items-center min-h-11 rounded-sm px-2 py-2 text-muted-foreground hover:text-foreground hover:underline hover:underline-offset-4 lg:px-3",
          }}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
