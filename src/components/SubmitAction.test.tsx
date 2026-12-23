import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SubmitAction } from "./SubmitAction";

describe("public forms before hydration", () => {
  it("disables native submission and explains how to proceed without scripts", () => {
    const html = renderToStaticMarkup(
      <SubmitAction busy={false} working="Reading…" noScript="Enable JavaScript to check.">
        Check homepage
      </SubmitAction>,
    );
    expect(html).toMatch(/<button\b[^>]*type="submit"[^>]*\bdisabled=/);
    expect(html).toContain("Check homepage");
    expect(html).toContain("Loading…");
    expect(html).toMatch(/<noscript[^>]*>Enable JavaScript to check\.<\/noscript>/);
    expect(html).not.toContain("Reading…");
  });
});
