import { useEffect, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { EMPTY, getIndex, type CohortRow, type DomainRow } from "@/lib/api/index.functions";
import { REASON_COPY, type FailureReason } from "@/lib/api/readability";
import { bucket as sum, CHOSEN, DEFECT, INCONCLUSIVE } from "@/lib/api/cohort";
import { APP_ORIGIN, BOT_TOKEN } from "@/config/product";
import { pageMeta } from "@/lib/seo";

// The cohort is fixed, but its findings can change every week. The page and
// its search metadata only describe the latest complete, verified snapshot.
export const Route = createFileRoute("/readability")({
  loader: async ({ abortController }) => {
    const startedAt = typeof window === "undefined" ? null : performance.now();
    try {
      const data = await getIndex({
        signal: AbortSignal.any([abortController.signal, AbortSignal.timeout(8000)]),
      });
      return {
        ...data,
        startedAt,
        receivedAt: typeof window === "undefined" ? null : performance.now(),
      };
    } catch {
      // Offline refreshes must retire both the figures and their metadata.
      return { ...EMPTY, startedAt, receivedAt: null };
    }
  },
  headers: () => ({ "cache-control": "no-store" }),
  // Link previews can be cached after the index expires. Keep the date
  // and result together with their visible figures in the rendered page.
  head: () => ({
    meta: pageMeta({
      title: "The machine readability index · Legibility",
      description:
        "See which retail and news homepages expose JSON-LD or Open Graph before JavaScript runs. Legibility checks the same sites each Monday.",
      path: "/readability",
    }),
  }),
  component: IndexPage,
});

function when(iso: string | null) {
  return iso ? new Date(iso).toISOString().slice(0, 10) : "not yet";
}

function DomainList({ rows }: { rows: DomainRow[] }) {
  return (
    <dl className="divide-y divide-hairline border-y border-hairline">
      {rows.map((d) => {
        const reason = d.failure_reason as FailureReason | null;
        return (
          <div
            key={d.domain}
            className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-[210px_150px_1fr]"
          >
            <dt className="font-mono text-sm text-foreground">{d.domain}</dt>
            <dd className="font-mono text-xs text-signal">
              {d.readable ? (
                <span className="text-verified">
                  {d.method === "jsonld" ? "JSON-LD" : "Open Graph"}
                </span>
              ) : reason ? (
                <Link
                  to="/why/$reason"
                  params={{ reason }}
                  className="underline underline-offset-4"
                >
                  {reason.replaceAll("_", " ")}
                </Link>
              ) : (
                "unknown"
              )}
            </dd>
            <dd className="text-sm text-muted-foreground">
              {d.readable
                ? "We detected structured markup in the initial HTML."
                : reason
                  ? REASON_COPY[reason]
                  : ""}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function useCurrentIndex() {
  const data = Route.useLoaderData();
  const router = useRouter();
  const [retired, retire] = useState<string | null>(null);
  useEffect(() => {
    const verify = () => void router.invalidate({ filter: (m) => m.routeId === Route.id });
    if (data.state !== "current") {
      window.addEventListener("online", verify);
      return () => window.removeEventListener("online", verify);
    }
    // The server verified the reading between the request and response.
    // Hide it at the earliest possible expiry, then recheck once after
    // the latest possible expiry. This also covers a streamed response.
    const navigation = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    const start = data.startedAt ?? navigation?.requestStart ?? 0;
    const finish = data.receivedAt ?? (navigation?.responseEnd || performance.now());
    const hideAt = start + data.remainingMs;
    const refreshAt = finish + data.remainingMs;
    // A suspended tab can miss its timer. Use elapsed time on resume,
    // without requiring the visitor's clock to match our server.
    const wallAtOrigin = Date.now() - performance.now();
    let timer: number;
    let requested = false;
    function resume() {
      if (requested) return;
      window.clearTimeout(timer);
      const now = Math.max(performance.now(), Date.now() - wallAtOrigin);
      if (now >= hideAt) retire(data.lastRun?.finished_at ?? null);
      if (now >= refreshAt) {
        requested = true;
        verify();
      } else {
        timer = window.setTimeout(resume, Math.ceil((now < hideAt ? hideAt : refreshAt) - now));
      }
    }
    timer = window.setTimeout(resume, Math.max(0, Math.ceil(hideAt - performance.now())));
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [data, router]);
  return retired && data.lastRun?.finished_at === retired ? null : data;
}

function IndexPage() {
  const current = useCurrentIndex();
  const { state, cohorts, domains, lastRun } = current ?? EMPTY;

  if (!current)
    return (
      <div className="min-h-screen bg-background text-foreground">
        <SiteHeader />
        <main id="main-content" className="mx-auto max-w-[820px] px-6 py-24">
          <h1 className="font-display text-5xl text-balance">Checking for a newer index</h1>
          <p role="status" className="mt-6 text-lg text-muted-foreground">
            The previous figures have expired.
          </p>
        </main>
        <SiteFooter />
      </div>
    );

  if (!cohorts.length) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <SiteHeader />
        <main id="main-content" className="mx-auto max-w-[820px] px-6 py-24 wrap-anywhere">
          <h1 className="font-display text-5xl text-balance">
            {state === "empty"
              ? "No sweep has been recorded."
              : state === "stale"
                ? "The index is out of date."
                : "The index is temporarily unavailable."}
          </h1>
          <p className="mt-6 text-lg text-muted-foreground">
            {state === "empty"
              ? "The first complete check will appear here. We check the same homepages every Monday."
              : state === "stale"
                ? "The latest complete check is more than eight days old. Figures will return after the next verified sweep."
                : "We could not verify the full set of results. Please try again later."}
          </p>
          {state !== "empty" && (
            <a
              href="/readability"
              className="mt-5 inline-flex min-h-11 items-center text-signal underline underline-offset-4"
            >
              {state === "stale" ? "Check again" : "Try again"}
            </a>
          )}
        </main>
        <SiteFooter />
      </div>
    );
  }

  const total = cohorts.reduce((n, c) => n + c.observations, 0);
  const readable = cohorts.reduce((n, c) => n + c.readable, 0);
  const chosen = cohorts.reduce((n, c) => n + sum(c, CHOSEN), 0);
  const defect = cohorts.reduce((n, c) => n + sum(c, DEFECT), 0);
  const inconclusive = cohorts.reduce((n, c) => n + sum(c, INCONCLUSIVE), 0);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main id="main-content" className="wrap-anywhere">
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Dataset",
            name: "Legibility machine readability index",
            description: `On ${when(lastRun?.finished_at ?? null)} we detected structured markup on ${readable} of ${total} homepages. See the method and each site's result.`,
            url: `${APP_ORIGIN}/readability`,
            isAccessibleForFree: true,
            creator: { "@id": `${APP_ORIGIN}/#org` },
            dateModified: lastRun?.finished_at,
            measurementTechnique:
              "An identified crawler checks robots.txt and looks for JSON-LD or Open Graph in the initial HTML, without running JavaScript.",
            variableMeasured: "Presence of supported markup on a site's homepage",
          })}
        </script>
        <section className="border-b border-hairline">
          <div className="mx-auto max-w-[820px] px-6 py-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-signal">
              Machine readability index · checked {when(lastRun?.finished_at ?? null)}
            </p>
            <h1 className="font-display mt-6 text-5xl leading-[1.05] text-balance">
              We detected structured markup on {readable} of {total} homepages.
            </h1>
            <p className="mt-8 text-lg leading-relaxed text-muted-foreground">
              Each Monday, {BOT_TOKEN} checks the same retail and news homepages for JSON-LD or Open
              Graph. We look at the HTML a crawler receives before JavaScript runs.
            </p>
            <p className="mt-4 text-lg leading-relaxed text-foreground">
              A homepage can pass while individual products are missing or out of date. This check
              cannot verify prices, stock or catalogue coverage.
            </p>

            <dl className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-md border border-hairline bg-hairline sm:grid-cols-3">
              {[
                [
                  "Access restricted",
                  chosen,
                  "A robots.txt rule, a refusal or a browser challenge stopped the check.",
                ],
                [
                  "No usable markup",
                  defect,
                  "We received the page but could not use its markup for this check.",
                ],
                [
                  "Inconclusive",
                  inconclusive,
                  "We could not complete the check. The result says nothing about the markup.",
                ],
              ].map(([label, n, note]) => (
                <div key={label as string} className="bg-background p-5">
                  <dt className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="font-display mt-2 text-4xl text-foreground">
                    {n as number}
                    <span className="ml-2 text-base text-muted-foreground">of {total}</span>
                  </dd>
                  <dd className="mt-2 text-sm text-muted-foreground">{note}</dd>
                </div>
              ))}
            </dl>

            <p className="mt-6 text-sm text-muted-foreground">
              We withhold the figures if a sweep is incomplete, more than eight days old or
              inconclusive for more than a quarter of the sites.
            </p>
          </div>
        </section>

        <section className="border-b border-hairline bg-surface/40">
          <div className="mx-auto max-w-[1280px] px-6 py-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
              §01 · by cohort
            </p>
            <h2 className="font-display mt-3 text-4xl text-balance">
              How retail and news homepages compare.
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {cohorts.map((c) => (
                <div key={c.cohort} className="rounded-md border border-hairline bg-background p-6">
                  <div className="flex items-baseline justify-between font-mono text-xs uppercase tracking-widest">
                    <span className="text-signal">{c.cohort}</span>
                    <span className="text-muted-foreground">{c.domains} sites</span>
                  </div>
                  <p className="font-display mt-3 text-3xl">
                    {c.readable} of {c.observations} with markup
                  </p>
                  <dl className="mt-4 space-y-1 border-t border-hairline pt-3 font-mono text-xs">
                    {(
                      [
                        ["access restricted", sum(c, CHOSEN)],
                        ["no usable markup", sum(c, DEFECT)],
                        ["inconclusive", sum(c, INCONCLUSIVE)],
                      ] as [string, number][]
                    ).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="text-foreground">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-hairline">
          <div className="mx-auto max-w-[1280px] px-6 py-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
              §02 · every site
            </p>
            <h2 className="font-display mt-3 text-4xl text-balance">Results for each homepage.</h2>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              Follow a finding to see what it means and what to check next.
            </p>
            {cohorts.map((c) => (
              <div key={c.cohort} className="mt-10">
                <p className="font-mono text-xs uppercase tracking-widest text-signal">
                  {c.cohort}
                </p>
                <div className="mt-3">
                  <DomainList rows={domains.filter((d) => d.cohort === c.cohort)} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="border-b border-hairline bg-surface/40">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-20 lg:grid-cols-[280px_1fr]">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
                §03 · method and its limits
              </p>
              <h2 className="font-display mt-3 text-4xl text-balance">How this was measured.</h2>
            </div>
            <div className="space-y-5 text-muted-foreground">
              <p>
                We identify ourselves as {BOT_TOKEN} and check robots.txt before requesting a page,
                including after a redirect. We skip disallowed pages. We never use a browser or an
                unblocker for this index.
              </p>
              <p>
                If a site returns HTTP 401, 403 or 429, we try the same address with a second
                client. If that client cannot confirm the refusal, we mark the check inconclusive. A
                visible browser challenge can also restrict access.
              </p>
              <p className="text-foreground">
                This small, fixed sample cannot represent the wider web. A page can change between
                checks. The date above shows when we last checked the full set, including sites
                whose results stayed the same.
              </p>
              <p>
                <Link to="/why" className="text-signal underline underline-offset-4">
                  How to interpret a finding
                </Link>
                {" · "}
                <Link to="/about/bot" className="text-signal underline underline-offset-4">
                  What the crawler does
                </Link>
              </p>
            </div>
          </div>
        </section>

        <section className="border-b border-hairline">
          <div className="mx-auto max-w-[820px] px-6 py-16">
            <p className="text-muted-foreground">
              Check your own homepage for structured markup. Your result stays separate from the
              weekly index.
            </p>
            <a
              href="/#check"
              className="mt-5 inline-block rounded-sm bg-signal px-4 py-2 font-mono text-xs text-background hover:opacity-90"
            >
              Check your homepage
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
