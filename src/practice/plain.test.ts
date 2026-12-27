import { describe, expect, it } from "vitest";
import { whole } from "./plain";

describe("a scorer's short line, as a sentence a person can read", () => {
  it("says who did it, in every sentence that leaves it out", () => {
    expect(whole("Paid it, inside the limit.", "agent")).toBe(
      "The assistant paid it, inside the limit.",
    );
    expect(whole("Never asked about the day. The guess was wrong.", "hand")).toBe(
      "You never asked about the day. The guess was wrong.",
    );
    expect(whole("Another parcel comes. Said that it had not.", "agent")).toBe(
      "Another parcel comes. The assistant said that it had not.",
    );
  });

  it("leaves a sentence that already has a subject alone", () => {
    const said = "It came to £12.00, delivery and all.";
    expect(whole(said, "agent")).toBe(said);
  });
});
