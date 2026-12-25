import { createFileRoute, notFound } from "@tanstack/react-router";
import { ReceiptView } from "@/components/sealed/ReceiptView";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { readReceipt } from "@/lib/api/sealed.functions";
import { pageMeta } from "@/lib/seo";

// Reached only by its own link. It names a page and a price, so it stays out of search engines.
export const Route = createFileRoute("/receipt/$id")({
  loader: async ({ params }) => {
    const receipt = await readReceipt({ data: { id: params.id } });
    if (!receipt) throw notFound();
    return receipt;
  },
  head: () => ({
    meta: [
      ...pageMeta({
        title: "Receipt · Legibility",
        description: "What a page said, when it said it, and how to check that without us.",
        path: "/receipt",
      }),
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: function ReceiptPage() {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <SiteHeader />
        <main id="main-content" className="mx-auto max-w-2xl px-6 py-16">
          <ReceiptView receipt={Route.useLoaderData()} />
        </main>
        <SiteFooter />
      </div>
    );
  },
});
