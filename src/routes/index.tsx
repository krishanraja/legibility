import { createFileRoute } from "@tanstack/react-router";
import { EvidenceHome } from "@/components/home/EvidenceHome";

const EVIDENCE_WORDS = {
  title: "A dated record of what a shop page showed · Legibility",
  description:
    "Check what a person can read on a shop page and what an AI shopping agent can take from it. Keep a sealed snapshot for a dispute or an audit.",
};
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/")({
  head: () => ({ meta: pageMeta({ ...EVIDENCE_WORDS, path: "/" }) }),
  component: EvidenceHome,
});
