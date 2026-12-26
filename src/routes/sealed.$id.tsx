import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { onDay, saveFile } from "@/components/sealed/format";
import { KeptDays } from "@/components/sealed/KeptDays";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Button } from "@/components/ui/button";
import { proofFile, type ProofRow } from "@/lib/api/proof-file";
import { readProof, readSealedPage } from "@/lib/api/sealed.functions";
import { pageMeta } from "@/lib/seo";

// A bought page, at an address nobody can guess. Search engines are told to leave it alone.
export const Route = createFileRoute("/sealed/$id")({
  loader: async ({ params }) => {
    const page = await readSealedPage({ data: { id: params.id } });
    if (!page) throw notFound();
    return page;
  },
  head: () => ({
    meta: [
      ...pageMeta({
        title: "Your sealed page · Legibility",
        description: "What a page said on the days you bought, with the proof to take away.",
        path: "/sealed",
      }),
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Sealed,
});

function Sealed() {
  const page = Route.useLoaderData();
  const { id } = Route.useParams();
  const router = useRouter();
  const [state, setState] = useState<"ready" | "busy" | "failed">("ready");

  async function save(url: string, wanted: number) {
    setState("busy");
    try {
      const rows: ProofRow[] = [];
      for (;;) {
        const more: ProofRow[] = await readProof({
          data: { id, after: rows.at(-1)?.day ?? null },
        });
        rows.push(...more);
        if (more.length < 20) break;
      }
      if (rows.length < wanted) throw new Error("Some days are missing");
      saveFile("sealed-page.zip", proofFile(url, rows));
      setState("ready");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="mx-auto max-w-2xl px-6 py-16">
        {page.state !== "paid" ? (
          <>
            <h1 className="font-display text-5xl text-balance">
              {page.state === "checking"
                ? "We are checking your payment"
                : "This page is not paid for yet"}
            </h1>
            <p className="mt-4 text-muted-foreground">
              {page.state === "checking"
                ? "The payment service did not answer. If you paid, your page opens here. Keep this address."
                : "If you have just paid, give it a minute and look again. Keep this address."}
            </p>
            <Button
              className="mt-8 min-h-11 bg-signal text-background hover:opacity-90"
              onClick={() => void router.invalidate()}
            >
              Look again
            </Button>
          </>
        ) : (
          <>
            <h1 className="font-display text-5xl text-balance">
              {page.days.length === 1
                ? `What this page said on ${onDay(page.days[0].day)}`
                : `What this page said on ${page.days.length} days`}
            </h1>
            <p className="mt-4 break-words text-muted-foreground">{page.url}</p>
            {page.days.length ? (
              <>
                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <Button
                    disabled={state === "busy"}
                    onClick={() => void save(page.url, page.days.length)}
                    className="min-h-11 bg-signal text-background hover:opacity-90"
                  >
                    {state === "busy" ? "Putting it together…" : "Save the proof"}
                  </Button>
                  <p className="text-sm text-muted-foreground">
                    One zip. Its READ-ME says how to check it without us.
                  </p>
                </div>
                <p role="alert" className="mt-3 text-sm text-signal">
                  {state === "failed" && "The proof did not save. Try again."}
                </p>
                <KeptDays days={page.days} />
              </>
            ) : (
              <p className="mt-4">
                This shop asked us to stop showing its pages. Write to founders@legibility.io and we
                will return your payment.
              </p>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
