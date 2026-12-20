import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { API_BASE, DEMO_GTIN } from "@/config/product";
import { FirstRead } from "./FirstRead";

vi.mock("@/components/auth/AuthModal", () => ({ AuthModal: () => null }));

describe("First read", () => {
  it("keeps a signed-out reader away from a dashboard redirect", () => {
    const html = renderToStaticMarkup(<FirstRead signedIn={false} />);
    expect(html).toContain("Sign in");
    expect(html).not.toContain("/dashboard/keys");
  });

  it("links to key creation and guards against an unset key", () => {
    const html = renderToStaticMarkup(<FirstRead signedIn />);
    for (const part of [
      "/dashboard/keys",
      DEMO_GTIN,
      API_BASE,
      "LEGIBILITY_API_KEY:?",
      "product: null",
      "/docs/errors",
    ]) {
      expect(html).toContain(part);
    }
  });
});
