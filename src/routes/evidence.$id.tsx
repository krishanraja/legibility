import { createFileRoute, notFound } from "@tanstack/react-router";
import { PackView } from "@/components/evidence/PackView";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { readEvidence } from "@/lib/api/capture.functions";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/evidence/$id")({
  loader: async ({ params }) => {
    const pack = await readEvidence({ data: { id: params.id } });
    if (!pack) throw notFound();
    return pack;
  },
  head: ({ params }) => ({
    meta: [
      ...pageMeta({
        title: "Evidence pack · Legibility",
        description:
          "What one shop page showed a person and an AI shopping agent, with the time and the outside signature.",
        path: `/evidence/${params.id}`,
      }),
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Evidence,
});

function Evidence() {
  const pack = Route.useLoaderData();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content">
        <PackView pack={pack} />
      </main>
      <SiteFooter />
    </div>
  );
}
