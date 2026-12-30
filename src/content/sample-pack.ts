// A made-up pack, so a visitor can see the shape without naming a real shop. The record and its
// fingerprint are real text and a real SHA-256, so the first check on the page works on it.
import { disputeNotes } from "@/lib/api/capture-compare";
import { DISPUTE_LIMITS, type AgentFacts, type SeenFacts } from "@/lib/api/capture-facts";
import type { EvidencePack } from "@/lib/api/evidence-pack";

const seen: SeenFacts = {
  title: "Brass lamp",
  price: "£60.00",
  stock: "In stock",
  shipping: "Free delivery over £40",
  returns: "Returns within 14 days",
  checkout: null,
};
const agent: AgentFacts = {
  title: "Brass lamp",
  price: "80",
  stock: "https://schema.org/InStock",
  shipping: null,
  returns: '{"@type":"MerchantReturnPolicy","merchantReturnDays":30}',
  checkout: null,
  currency: "GBP",
  availability: "https://schema.org/InStock",
};
const facts = {
  id: "sampleSampleSample0001",
  page: "https://shop.example/lamp",
  shop: "shop.example",
  page_kind: "product" as const,
  source: "check" as const,
  read_at: "2026-12-29T12:00:00.000Z",
  page_sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  seen,
  agent,
  robots: {
    allowed: true,
    detail: "robots.txt allowed this read, or the shop has no robots.txt file.",
  },
  worker: null,
};

export const SAMPLE_PACK: EvidencePack = {
  id: facts.id,
  page: facts.page,
  shop: facts.shop,
  page_kind: facts.page_kind,
  read_at: facts.read_at,
  stamped_at: "2026-12-29T12:00:01.000Z",
  sha256: "96b116a9f8ca49bfd0aaf5a79a6a6a57d9c8b8dc3086ae50cccb68e0b85cb1e4",
  page_sha256: facts.page_sha256,
  stamp: "",
  clock: "DigiCert",
  seen,
  agent,
  robots: facts.robots,
  worker: facts.worker,
  disputes: disputeNotes(seen, agent),
  verify: [],
  limits: DISPUTE_LIMITS,
  statement: JSON.stringify({
    v: 1,
    kind: "capture",
    ...facts,
    note: "A made-up sample. It is not a reading of a real shop.",
  }),
};
