import { useEffect, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { EMPTY, getIndex, type CohortRow, type DomainRow } from "@/lib/api/index.functions";
import { REASON_COPY, type FailureReason } from "@/lib/api/readability";
import { bucket as sum, CHOSEN, DEFECT, INCONCLUSIVE } from "@/lib/api/cohort";
import { APP_ORIGIN, BOT_TOKEN } from "@/config/product";
import { pageMeta } from "@/lib/seo";
import { buttonVariants } from "@/components/ui/button";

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
    <dl className="rows">
      {rows.map((d) => {
        const reason = d.failure_reason as FailureReason | null;
        return (
          <div
            key={d.domain}
            className="grid grid-cols-1 gap-x-6 gap-y-1 lg:grid-cols-[minmax(0,18rem)_minmax(0,14rem)_minmax(0,1fr)]"
          >
            <dt className="font-[650]">{d.domain}</dt>
            <dd>
              {d.readable ? (
                <span>{d.method === "jsonld" ? "JSON-LD" : "Open Graph"}</span>
              ) : reason ? (
                <Link
                  to="/why/$reason"
                  params={{ reason }}
                  className="inline-flex min-h-11 items-center lg:min-h-0"
                >
                  {reason.replaceAll("_", " ")}
                </Link>
              ) : (
                "unknown"
              )}
            </dd>
            <dd className="text-base">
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
        <main id="main-content" className="wrap band">
          <h1 className="max-w-[16em]">Checking for a newer index</h1>
          <p role="status" className="lede mt-6 max-w-[38em]">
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
        <main id="main-content" className="wrap band wrap-anywhere">
          <h1 className="max-w-[16em]">
            {state === "empty"
              ? "No sweep has been recorded."
              : state === "stale"
                ? "The index is out of date."
                : "The index is temporarily unavailable."}
          </h1>
          <p className="lede mt-6 max-w-[38em]">
            {state === "empty"
              ? "The first complete check will appear here. We check the same homepages every Monday."
              : state === "stale"
                ? "The latest complete check is more than eight days old. Figures will return after the next verified sweep."
                : "We could not verify the full set of results. Please try again later."}
          </p>
          {state !== "empty" && (
            <a
              href="/readability"
              className="mt-5 inline-flex min-h-11 items-center font-semibold underline"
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
        <section className="band">
          <div className="wrap">
            <h1 className="max-w-[18em]">
              We detected structured {`markup\u00a0on ${readable}\u00a0of\u00a0${total}`} homepages.
            </h1>
            <p className="label-line mt-5">
              Machine readability index · checked{" "}
              <span className="whitespace-nowrap">{when(lastRun?.finished_at ?? null)}</span>
            </p>
            <p className="lede mt-6 max-w-[38em]">
              Each Monday, {BOT_TOKEN} checks the same retail and news homepages for JSON-LD or Open
              Graph. We look at the HTML a crawler receives before JavaScript runs.
            </p>
            <p className="lede mt-4 max-w-[38em]">
              A homepage can pass while individual products are missing or out of date. This check
              cannot verify prices, stock or catalogue coverage.
            </p>

            <dl className="mt-12 grid grid-cols-1 gap-x-11 gap-y-8 md:grid-cols-3">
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
                <div key={label as string} className="band-rule pt-4">
                  <dt className="label-line">{label}</dt>
                  <dd className="figure mt-3">
                    {n as number}
                    <small>of {total}</small>
                  </dd>
                  <dd className="mt-3 text-base">{note}</dd>
                </div>
              ))}
            </dl>

            <p className="small-print mt-8 max-w-[46em]">
              We withhold the figures if a sweep is incomplete, more than eight days old or
              inconclusive for more than a quarter of the sites.
            </p>
          </div>
        </section>

        <section className="band band-ink">
          <div className="wrap">
            <h2 className="headline-band max-w-[14em]">How retail and news homepages compare.</h2>
            <div className="mt-10 grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-2">
              {cohorts.map((c) => (
                <div key={c.cohort} className="border-t-[3px] border-background pt-4">
                  <div className="label-line flex items-baseline justify-between gap-4">
                    <span className="first-letter:uppercase">{c.cohort}</span>
                    <span>{c.domains} sites</span>
                  </div>
                  <p className="headline-row font-display mt-3 text-balance text-gold">
                    {c.readable} of {c.observations} with markup
                  </p>
                  <dl className="mt-5 text-base">
                    {(
                      [
                        ["access restricted", sum(c, CHOSEN)],
                        ["no usable markup", sum(c, DEFECT)],
                        ["inconclusive", sum(c, INCONCLUSIVE)],
                      ] as [string, number][]
                    ).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex justify-between gap-4 border-t border-stone py-2"
                      >
                        <dt className="first-letter:uppercase">{k}</dt>
                        <dd className="font-bold">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="band">
          <div className="wrap">
            <h2 className="headline-band">Results for each homepage.</h2>
            <p className="lede mt-5 max-w-[38em]">
              Follow a finding to see what it means and what to check next.
            </p>
            {cohorts.map((c) => (
              <div key={c.cohort} className="mt-10">
                <h3 className="first-letter:uppercase">{c.cohort}</h3>
                <div className="mt-4">
                  <DomainList rows={domains.filter((d) => d.cohort === c.cohort)} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="band band-rule">
          <div className="wrap grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <h2>How this was measured.</h2>
            <div className="max-w-[38em] space-y-5">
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
              <p>
                This small, fixed sample cannot represent the wider web. A page can change between
                checks. The date above shows when we last checked the full set, including sites
                whose results stayed the same.
              </p>
              <p>
                <Link to="/why">How to interpret a finding</Link>
                {" · "}
                <Link to="/about/bot">What the crawler does</Link>
              </p>
            </div>
          </div>
        </section>

        <section className="band band-gold">
          <div className="wrap">
            <p className="lede max-w-[38em]">
              Check your own homepage for structured markup. Your result stays separate from the
              weekly index.
            </p>
            <a href="/#check" className={buttonVariants({ size: "lg", className: "mt-6" })}>
              Check your homepage
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
