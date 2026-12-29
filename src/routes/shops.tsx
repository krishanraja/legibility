import { createFileRoute, notFound } from "@tanstack/react-router";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { readNamedRecord } from "@/lib/api/capture.functions";
import { pageMeta } from "@/lib/seo";

// Named shop results stay off until a lawyer has read the plan and Krish turns the switch on.
export const Route = createFileRoute("/shops")({
  loader: async () => {
    const rows = await readNamedRecord();
    if (!rows.length) throw notFound();
    return rows;
  },
  head: () => ({
    meta: [
      ...pageMeta({
        title: "Sealed shop records · Legibility",
        description: "Dated records of what named shops showed.",
        path: "/shops",
      }),
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Shops,
});

function Shops() {
  const rows = Route.useLoaderData();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="wrap band">
        <h1>Sealed shop records</h1>
        <ul className="mt-6 space-y-2">
          {rows.map((row) => (
            <li key={row.id}>
              {row.shop}: {row.page} at {row.stamped_at}
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </div>
  );
}
