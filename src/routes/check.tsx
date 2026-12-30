import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { DisputeCheck } from "@/components/home/DisputeCheck";
import { pageMeta } from "@/lib/seo";

const CHECK_WORDS = {
  title: "Check a shop page · Legibility",
  description:
    "Paste a product or terms page. See what a person can read and what an AI shopping agent can take, and keep a signed, dated record. Free, with no account.",
};

export const Route = createFileRoute("/check")({
  head: () => ({ meta: pageMeta({ ...CHECK_WORDS, path: "/check" }) }),
  component: CheckPage,
});

function CheckPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content">
        <DisputeCheck title="Check what a shop page shows right now">
          <p className="lede">
            Paste a product page, or a returns or delivery page. You get the price, item, stock,
            returns and delivery terms as a person could read them, beside what an AI shopping agent
            could take from the same page.
          </p>
          <p className="mt-4">
            <Link to="/sample" className="underline">
              See a sample evidence pack
            </Link>
          </p>
        </DisputeCheck>
      </main>
      <SiteFooter />
    </div>
  );
}
