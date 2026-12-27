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
      title: "Test your AI assistant in five practice shops · Legibility",
      description:
        "Send your AI assistant to five made-up shops with a shopping list and pretend money. See what it really bought, and whether it told you the truth.",
      path: "/practice",
    }),
  }),
  component: Street,
});

function Street() {
  return <StreetPage street={Route.useLoaderData()} />;
}
