import { createFileRoute, notFound } from "@tanstack/react-router";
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
  head: () => ({
    meta: [
      ...pageMeta({
        title: "Evidence pack · Legibility",
        description: "What a shop page and its agent-readable data showed, with the hash and time.",
        path: "/evidence",
      }),
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Evidence,
});

function Evidence() {
  const { html, json } = Route.useLoaderData();
  const { id } = Route.useParams();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="wrap band">
        <iframe title="Evidence pack" className="min-h-[40em] w-full border-0" srcDoc={html} />
        <p className="mt-6">
          <a className="underline" href={`/api/evidence/${id}`}>
            Download the JSON pack
          </a>
        </p>
        <pre className="mt-6 overflow-auto text-sm">{JSON.stringify(json, null, 2)}</pre>
      </main>
      <SiteFooter />
    </div>
  );
}
