import { describe, it, expect } from "vitest";
import { destinations, signInDestination } from "./destination";

describe("account destinations", () => {
  it.each(["dashboard", "keys", "starter", "growth"] as const)(
    "keeps the %s destination after requesting a fresh link",
    (name) => {
      const url = new URL(destinations[name].path, "https://example.test");
      url.hash = "error=expired";
      url.searchParams.set("error_code", "otp_expired");
      expect(signInDestination(url.pathname, url.searchParams)).toBe(name);
      expect(url.origin).toBe("https://example.test");
      expect(url.pathname).toMatch(/^\/dashboard(?:\/keys|\/billing)?$/);
    },
  );
  it.each([
    ["/dashboard/billing", "?plan=starter&plan=growth"],
    ["/dashboard/billing", "?plan=growth&status=success"],
    ["/dashboard/billing", "?plan=free"],
    ["/dashboard/billing", "?plan=constructor"],
    ["/dashboard/billing", "?plan=https://example.test"],
    ["/dashboard/keys/../billing", "?plan=growth"],
    ["//elsewhere.example", "?next=//elsewhere.example"],
    ["/dashboard", "?plan=starter&next=//elsewhere.example"],
  ])("does not act on ambiguous or invented parameters (%#)", (page, query) => {
    expect(signInDestination(page, new URLSearchParams(query))).toBe("dashboard");
  });
});
