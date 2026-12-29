import { createFileRoute } from "@tanstack/react-router";
import { DisputeCheck } from "@/components/home/DisputeCheck";

const DISPUTE_WORDS = {
  title: "What would an AI shopping agent see? · Legibility",
  description:
    "Paste a product or terms page. See what a person can read, what an agent can take, and keep one free sealed snapshot.",
};
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/check")({
  head: () => ({ meta: pageMeta({ ...DISPUTE_WORDS, path: "/check" }) }),
  component: DisputeCheck,
});
