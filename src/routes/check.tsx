import { createFileRoute, redirect } from "@tanstack/react-router";
import { HOME_WORDS, homeFaq, HomePage } from "@/components/home/HomePage";
import { frontPageOpen } from "@/lib/api/visits.functions";
import { pageMeta } from "@/lib/seo";

// The homepage check, the plans and the questions, while the shopper's record is the front page
// (LEGIBILITY_VISITS). Until then the front page holds them, and this address leads there: a
// browser keeps the part after "#" when it follows the redirect.
export const Route = createFileRoute("/check")({
  loader: async () => {
    if (!(await frontPageOpen())) throw redirect({ to: "/" });
  },
  head: () => ({ meta: pageMeta({ ...HOME_WORDS, path: "/check" }), scripts: homeFaq() }),
  component: HomePage,
});
