import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SAMPLE_PACK } from "@/content/sample-pack";
import { comparisonSummary } from "@/content/evidence-words";
import { disputeNotes } from "@/lib/api/capture-compare";
import { fingerprint } from "@/lib/api/seal";
import { PackView } from "@/components/evidence/PackView";
import { DisputeResultView, type DisputeResult } from "./DisputeCheck";

const result: DisputeResult = {
  page: "https://shop.example/lamp",
  disputes: SAMPLE_PACK.disputes,
  robots: { allowed: true, detail: "robots.txt allowed this read." },
  snapshot: null,
  limits: "It does not prove that a buyer agreed.",
};

describe("the evidence pages", () => {
  it("shows a made-up sample whose fingerprint is the real one for its text", () => {
    expect(SAMPLE_PACK.page).toContain("shop.example");
    expect(SAMPLE_PACK.limits).toMatch(/does not prove/);
    expect(fingerprint(SAMPLE_PACK.statement)).toBe(SAMPLE_PACK.sha256);
    const said = JSON.parse(SAMPLE_PACK.statement);
    expect(disputeNotes(said.seen, said.agent)).toEqual(SAMPLE_PACK.disputes);
  });

  it("says what disagrees first, and leaves out a topic neither view showed", () => {
    const html = renderToStaticMarkup(<DisputeResultView result={result} />);
    expect(html).toContain("disagree about: price and returns.");
    expect(html).toContain("Only on the page");
    expect(html).not.toContain("Checkout");
    expect(html).toContain("could not be kept");
  });

  it("gives the way back to a kept record", () => {
    const html = renderToStaticMarkup(
      <DisputeResultView
        result={{
          ...result,
          snapshot: {
            id: "a",
            url: "https://legibility.io/evidence/a",
            sha256: "b",
            stamped_at: "2026-12-29T12:00:01.000Z",
            json: "https://legibility.io/api/evidence/a",
          },
        }}
      />,
    );
    expect(html).toContain("29 December 2026");
    expect(html).toContain('href="https://legibility.io/evidence/a"');
  });

  it("has a sentence for every outcome", () => {
    const say = (match: "same" | "page_only" | "neither") =>
      comparisonSummary([{ topic: "price", match }]);
    expect(say("same")).toMatch(/agree about: price/);
    expect(say("page_only")).toMatch(/does not give it to an agent: price/);
    expect(say("neither")).toMatch(/did not show enough/);
  });

  it("never offers the sample's missing signature, and does offer a real one", () => {
    const sample = renderToStaticMarkup(<PackView pack={SAMPLE_PACK} sample />);
    expect(sample).toContain("made up");
    expect(sample).not.toContain("Save the signature");
    expect(sample).not.toContain("/api/evidence/");
    const real = renderToStaticMarkup(<PackView pack={SAMPLE_PACK} />);
    expect(real).toContain("Save the signature");
    expect(real).toContain(`/api/evidence/${SAMPLE_PACK.id}`);
  });
});
