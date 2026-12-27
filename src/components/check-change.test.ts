import { describe, it, expect } from "vitest";
import { compareChecks, developerNote, type Reading } from "./check-change";
const first: Reading = {
  host: "demo.example",
  checked_at: "2026-12-21T08:00:00Z",
  readable: false,
  reason: "no_structured_data",
  detail: "No structured data",
  http_status: 200,
  method: "none",
};
const next: Reading = {
  ...first,
  checked_at: "2026-12-22T08:00:00Z",
  readable: true,
  reason: null,
  detail: "1 JSON-LD block",
  method: "jsonld",
};
describe("Check the change", () => {
  it("keeps the initial scope and dates", () => {
    expect(compareChecks(first, next)).toMatch(/now find the basic details/);
    const note = developerNote({ ...next, signature: "never copy" } as Reading, first);
    expect(note).toContain("2026-12-21");
    expect(note).toContain("2026-12-22");
    expect(note).toContain("Initial HTML only");
    expect(note).not.toContain("never copy");
  });
  it.each(["blocked", "timeout", "robots_disallowed", "error"] as const)(
    "does not claim a repair after %s",
    (reason) => {
      expect(compareChecks(first, { ...next, readable: false, reason, method: "none" })).toContain(
        "cannot say",
      );
    },
  );
  it("ignores other sites and unordered dates", () => {
    expect(compareChecks(first, { ...next, host: "else.example" })).toBeNull();
    expect(developerNote(next, { ...first, host: "else.example" })).not.toContain("2026-12-21");
    expect(compareChecks(first, first)).toBeNull();
    expect(compareChecks(next, first)).toBeNull();
  });
  it("qualifies old methods and changed destinations", () => {
    expect(compareChecks({ ...first, legacy: true }, next)).toContain("cannot say");
    expect(
      compareChecks(first, { ...next, detail: "1 JSON-LD block (redirected to new.example)" }),
    ).toContain("a different page");
  });
  it("distinguishes unchanged and missing markup", () => {
    expect(compareChecks(first, { ...first, checked_at: next.checked_at })).toContain(
      "Nothing we check has changed",
    );
    expect(
      compareChecks(
        { ...next, checked_at: first.checked_at },
        { ...first, checked_at: next.checked_at },
      ),
    ).toContain("no longer");
  });
});
