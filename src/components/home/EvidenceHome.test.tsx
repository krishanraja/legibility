import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DisputeResultView } from "./DisputeCheck";
import { SAMPLE_PACK } from "@/content/sample-pack";

describe("the evidence pages", () => {
  it("shows a made-up sample and never a real shop name", () => {
    expect(SAMPLE_PACK.page).toContain("shop.example");
    expect(SAMPLE_PACK.limits).toMatch(/does not prove/);
  });

  it("labels a polished result for price, item and terms", () => {
    const html = renderToStaticMarkup(
      <DisputeResultView
        result={{
          page: "https://shop.example/lamp",
          seen: {},
          agent: {},
          disputes: [
            { topic: "price", seen: "£60.00", agent: "60", same: false },
            { topic: "item", seen: "Brass lamp", agent: "Brass lamp", same: true },
            { topic: "terms", seen: "30 days", agent: null, same: false },
          ],
          robots: { allowed: true, detail: "robots.txt allowed this read." },
          snapshot: null,
          limits: "It does not prove that a buyer agreed.",
        }}
      />,
    );
    expect(html).toContain("Price");
    expect(html).toContain("Different or missing");
    expect(html).toContain("Same");
    expect(html).toContain("could not be kept");
  });
});
