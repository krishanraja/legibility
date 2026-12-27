import { Plus } from "lucide-react";
import { CheckChange } from "@/components/CheckChange";
import { fromHistory } from "@/components/check-change";
import { usedTagCount, verdictHeadline, verdictLabel } from "@/lib/api/cohort";
import { useAuth } from "@/lib/auth";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { PageControls } from "@/components/admin/PageControls";
import { useDashboardPage } from "@/hooks/use-dashboard-read";
import { ReadFailure } from "@/components/ReadFailure";
import type { CheckRow } from "@/lib/api/check-history";
import { getMyChecks } from "@/lib/api/checks.functions";
import { CheckEvidence } from "@/components/CheckEvidence";
import { demoCurl } from "@/config/product";
import { buttonVariants } from "@/components/ui/button";

/**
 * The dashboard's first screen.
 *
 * It used to open "One call turns a URL or a barcode into a typed product object" over a curl
 * sample, which is a developer console for the old product. The person most likely to be
 * looking at it checked their domain on the front page, got a verdict, and made an account
 * because of it. So this leads with their domains and what was found, and the API keeps its
 * place one card further down for the audience llms.txt names as secondary.
 *
 * Checks are grouped by host so a repeat check reads as history rather than as a duplicate.
 */

type Grouped = { host: string; latest: CheckRow; earlier: CheckRow[] };

/** Newest first within a host, and hosts ordered by their most recent check. */
function groupByHost(checks: CheckRow[]): Grouped[] {
  const byHost = new Map<string, CheckRow[]>();
  for (const c of checks) {
    const list = byHost.get(c.host) ?? [];
    list.push(c);
    byHost.set(c.host, list);
  }
  return [...byHost.values()]
    .map((list) => {
      const sorted = [...list].sort((a, b) => b.checked_at.localeCompare(a.checked_at));
      return { host: sorted[0].host, latest: sorted[0], earlier: sorted.slice(1) };
    })
    .sort((a, b) => b.latest.checked_at.localeCompare(a.latest.checked_at));
}

function when(iso: string) {
  return iso.slice(0, 16).replace("T", " ") + " UTC";
}

function Verdict({
  check,
  earlier,
  onRepeat,
}: {
  check: CheckRow;
  earlier?: CheckRow;
  onRepeat: (check: CheckRow) => void;
}) {
  const reason = check.failure_reason;
  return (
    <div className="wrap-anywhere border-[3px] border-ink p-4 sm:p-6">
      <div className="result-meta">
        <span>{check.host}</span>
        <time dateTime={check.checked_at}>{when(check.checked_at)}</time>
      </div>
      {usedTagCount(check) ? (
        <>
          <h2 className="mt-4">Earlier check</h2>
          <p className="mt-3 max-w-[40rem] text-muted-foreground">
            We made this check with an older, less careful version of our checker. Please run a new
            check before you change anything on your site.
          </p>
          <p className="mt-4 border-t-[3px] border-ink pt-4">
            For your web team: {check.detail ?? "no details recorded"}
          </p>
          <p className="mt-2 text-muted-foreground">
            Way it was read: {check.method}
            {check.http_status != null && ` · HTTP ${check.http_status}`}
          </p>
        </>
      ) : (
        <>
          <h2 className="mt-4">
            {verdictHeadline(check.readable, reason, "this homepage", check.detail)}
          </h2>
          <CheckEvidence
            readable={check.readable}
            reason={reason}
            method={check.method}
            detail={check.detail}
          />
        </>
      )}
      <CheckChange before={earlier ? fromHistory(earlier) : undefined} after={fromHistory(check)} />
      <button
        type="button"
        aria-label={`Check this site again, ${check.host}`}
        onClick={() => onRepeat(check)}
        className={buttonVariants({ variant: "outline", className: "mt-5" })}
      >
        Check this site again
      </button>
    </div>
  );
}

function Overview() {
  const { data, loading, reload, showPage } = useDashboardPage(getMyChecks);
  const focusPage = useRef(false);
  const { nextCheck } = useAuth();
  const router = useRouter();
  const [openFailed, setOpenFailed] = useState(false);
  const repeat = async (check: CheckRow) => {
    if (!nextCheck) return;
    setOpenFailed(false);
    nextCheck.current = check;
    try {
      await router.navigate({ to: "/", hash: "check" });
      if (router.state.location.pathname === "/") return;
    } catch {
      // Keep the history usable if the checker route could not open.
    }
    nextCheck.current = null;
    setOpenFailed(true);
  };
  const checks = data?.rows ?? null;
  const groups = useMemo(() => (checks ? groupByHost(checks) : []), [checks]);

  return (
    <div className="space-y-6 sm:space-y-10">
      <div>
        <h1>Your sites</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          These are the homepage checks you have saved, with the newest first. Checks of the same
          site are shown together.
        </p>
        {groups.length > 0 && (
          <Link
            to="/"
            hash="check"
            className="mt-1 inline-flex min-h-11 items-center font-semibold underline"
          >
            Check another site
          </Link>
        )}
      </div>

      {openFailed && (
        <p role="alert">
          We could not open the homepage check. Please try again, or{" "}
          <a href="/#check" className="underline">
            start a new check
          </a>
          .
        </p>
      )}

      {data && (
        <PageControls
          name="saved checks"
          page={data}
          disabled={loading}
          focusOnLoad={focusPage}
          onChange={(n) => {
            focusPage.current = true;
            void showPage(n);
          }}
        />
      )}

      {loading && <p role="status">Loading your checks…</p>}
      {!loading && !data && (
        <ReadFailure retry={reload}>We could not load your saved checks.</ReadFailure>
      )}

      {checks !== null && groups.length === 0 && (
        <div className="wrap-anywhere border-t-[3px] border-ink pt-5">
          <div className="font-display text-2xl">No saved checks yet.</div>
          <p className="mt-3 max-w-xl text-muted-foreground">
            Check a homepage, then choose “Email me this result” and give the email address you
            signed in with. The check will then appear here. Checks you saved with this address
            before you signed in appear here too.
          </p>
          <Link
            to="/"
            hash="check"
            className={buttonVariants({ variant: "gold", className: "mt-5" })}
          >
            Check a site
          </Link>
        </div>
      )}

      {groups.map((g) => (
        <div key={g.host} className="space-y-3">
          <Verdict earlier={g.earlier[0]} check={g.latest} onRepeat={repeat} />
          {g.earlier.length > 0 && (
            <details className="disclosure !border-t-0 border-b-[3px] border-ink">
              <summary>
                <span>
                  {g.earlier.length} earlier check{g.earlier.length === 1 ? "" : "s"}
                </span>
                <Plus aria-hidden strokeWidth={3} strokeLinecap="square" />
              </summary>
              <ul className="divide-y divide-hairline border-t border-hairline">
                {g.earlier.map((c) => (
                  <li key={c.id} className="wrap-anywhere space-y-1 py-4">
                    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                      <time dateTime={c.checked_at} className="text-muted-foreground">
                        {when(c.checked_at)}
                      </time>
                      <span className="font-[650]">
                        {usedTagCount(c)
                          ? "Older check, made in a less careful way"
                          : verdictLabel(c.readable, c.failure_reason, c.detail)}
                      </span>
                    </div>
                    <p>For your web team: {c.detail ?? "no details recorded"}</p>
                    <p className="text-muted-foreground">Way it was read: {c.method}</p>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      ))}

      {/*
        The API, kept and demoted, in the same proportion the front page uses: the instrument
        behind the index rather than the headline.
      */}
      <div className="wrap-anywhere border-t-[3px] border-ink pt-5">
        <h2>For developers: look up a product with your software</h2>
        <p className="mt-3 max-w-2xl">
          To read a product by URL or barcode, create a secret key on the{" "}
          <Link to="/dashboard/keys" className="underline">
            API keys
          </Link>{" "}
          page. Set LEGIBILITY_API_KEY in your shell, then run this command.
        </p>
        <pre
          role="group"
          aria-label="REST product read command"
          tabIndex={0}
          className="command code-block mt-4 whitespace-pre"
        >
          {demoCurl()}
        </pre>
        <p className="mt-4 max-w-2xl text-muted-foreground">
          A trusted result uses one read, even when cached. An untrusted result uses no allowance.
          Check the source and timestamp before using a price.
        </p>
        <p className="mt-3 text-muted-foreground">
          Full reference in the{" "}
          <a href="/docs" className="underline">
            docs
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/dashboard/")({ component: Overview });
