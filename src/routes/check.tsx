import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { DisputeCheck } from "@/components/home/DisputeCheck";
import { pageMeta } from "@/lib/seo";

const CHECK_WORDS = {
  title: "Check a shop page · Legibility",
  description:
    "Paste a product or terms page. See what a person can read, what an agent can take, and keep one free sealed snapshot.",
};

export const Route = createFileRoute("/check")({
  head: () => ({ meta: pageMeta({ ...CHECK_WORDS, path: "/check" }) }),
  component: CheckPage,
});

function CheckPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="wrap band">
        <h1 className="max-w-[16em]">Check what a shop page showed</h1>
        <p className="lede mt-6 max-w-[38em]">
          The result compares the price, the item and the terms. robots.txt is the second signal.
          One sealed snapshot is free when the outside clock answers.
        </p>
        <div className="mt-8">
          <DisputeCheck heading={false} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
