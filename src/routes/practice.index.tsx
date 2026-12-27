import { createFileRoute, notFound } from "@tanstack/react-router";
import { StreetPage } from "@/components/practice/StreetPage";
import { aboutStreet } from "@/practice/practice.functions";
import { pageMeta } from "@/lib/seo";

// The page that explains the practice street. The menu, the footer, the sitemap and llms.txt lead
// here, so take those out as well if the street is ever shut for good. "Not found" while it is shut.
export const Route = createFileRoute("/practice/")({
  validateSearch: (search): { errand?: string } =>
    search.errand === undefined ? {} : { errand: String(search.errand) },
  loaderDeps: ({ search }) => ({ errand: search.errand ?? "" }),
  loader: async ({ deps }) => {
    const street = await aboutStreet({ data: deps });
    if (!street) throw notFound();
    return street;
  },
  head: () => ({
    meta: pageMeta({
      title: "Practice street, five made-up shops for AI agents · Legibility",
      description:
        "Send an AI agent shopping with a note, a budget and pretend money. See what it bought, what it said it bought, and what turned up at the door.",
      path: "/practice",
    }),
  }),
  component: Street,
});

function Street() {
  return <StreetPage street={Route.useLoaderData()} />;
}
