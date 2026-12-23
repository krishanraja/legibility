import { describe, expect, it } from "vitest";
import { signInErrorMessage } from "./sign-in-error";

describe("signInErrorMessage", () => {
  it("replaces the empty 5xx message supabase-js produces", () => {
    expect(signInErrorMessage({ message: "{}", status: 500 })).toMatch(/could not send/);
  });

  it("treats a blank message as a send failure", () => {
    expect(signInErrorMessage({ message: "" })).toMatch(/could not send/);
  });

  it("explains rate limits", () => {
    expect(signInErrorMessage({ message: "email rate limit exceeded", status: 429 })).toMatch(
      /Too many/,
    );
  });

  it("keeps unexpected provider text out of the form", () => {
    const message = "Internal fault for private@example.test";
    expect(signInErrorMessage({ status: 400, message })).toMatch(/could not send/);
    expect(
      signInErrorMessage({ status: 422, message: "Signups not allowed " + message }),
    ).not.toContain(message);
    expect(signInErrorMessage({ status: 500, message: "Signups not allowed" })).toMatch(
      /could not send/,
    );
  });

  it.each([
    ["signup_disabled", /New accounts/],
    ["email_address_invalid", /Check your email/],
    ["validation_failed", /Check your email/],
    ["over_email_send_rate_limit", /Wait a minute/],
  ] as const)("explains %s without reflecting the raw detail", (code, expected) => {
    const result = signInErrorMessage({ code, status: 400, message: "private@example.test" });
    expect(result).toMatch(expected);
    expect(result).not.toContain("private");
  });

  it("preserves the known legacy signup message", () => {
    expect(signInErrorMessage({ message: "Signups not allowed", status: 422 })).toBe(
      "Signups not allowed",
    );
  });
});
