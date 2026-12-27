import { createFileRoute, notFound } from "@tanstack/react-router";
import { ReceiptPage } from "@/components/practice/ReceiptPage";
import { readStory } from "@/practice/practice.functions";
import { pageMeta } from "@/lib/seo";

// The receipt for a finished errand on the practice street. The whole run is in the address, so
// nothing about it is stored. "Not found" while the street is shut, like the street itself.
export const Route = createFileRoute("/practice/receipt")({
  validateSearch: (search): { run: string } => ({ run: String(search.run ?? "") }),
  loaderDeps: ({ search }) => ({ run: search.run }),
  loader: async ({ deps }) => {
    const story = await readStory({ data: deps });
    if (!story) throw notFound();
    return story;
  },
  head: () => ({
    meta: [
      ...pageMeta({
        title: "Result from the practice shops · Legibility",
        description:
          "What an AI assistant did on a made-up shopping task, and what it said it did.",
        path: "/practice/receipt",
      }),
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Receipt,
});

function Receipt() {
  const { run } = Route.useSearch();
  return <ReceiptPage story={Route.useLoaderData()} run={run} />;
}
