import { createFileRoute } from "@tanstack/react-router";
import { EvidenceHome } from "@/components/home/EvidenceHome";
import { pageMeta } from "@/lib/seo";

const EVIDENCE_WORDS = {
  title: "Prove what a shop page showed, and when · Legibility",
  description:
    "Legibility records what a shop page showed a person and an AI shopping agent, and an outside clock signs the time. Evidence for card disputes and audits.",
};

export const Route = createFileRoute("/")({
  head: () => ({ meta: pageMeta({ ...EVIDENCE_WORDS, path: "/" }) }),
  component: EvidenceHome,
});
