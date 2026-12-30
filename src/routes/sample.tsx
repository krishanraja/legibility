import { createFileRoute, Link } from "@tanstack/react-router";
import { PackView } from "@/components/evidence/PackView";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { buttonVariants } from "@/components/ui/button";
import { SAMPLE_PACK } from "@/content/sample-pack";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/sample")({
  head: () => ({
    meta: pageMeta({
      title: "Sample evidence pack · Legibility",
      description:
        "A made-up evidence pack: what a person could read, what an AI shopping agent could take, the fingerprint, and how to check it yourself.",
      path: "/sample",
    }),
  }),
  component: SamplePack,
});

function SamplePack() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content">
        <PackView pack={SAMPLE_PACK} sample />
        <section className="band band-gold">
          <div className="wrap">
            <h2 className="max-w-[16em]">Make a real one</h2>
            <p className="lede mt-4 max-w-[38em]">
              Paste any public shop page. The check is free and needs no account.
            </p>
            <Link to="/check" className={buttonVariants({ size: "lg", className: "mt-6" })}>
              Check a page
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
