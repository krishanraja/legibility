import { describe, expect, it } from "vitest";
import { curly } from "./curly";

describe("curly", () => {
  it("turns an apostrophe the right way", () => {
    expect(curly("Why can't an agent read a person's page?")).toBe(
      "Why can\u2019t an agent read a person\u2019s page?",
    );
  });
  it("opens and closes quotation marks", () => {
    expect(curly('(together, "Mindmaker", "we")')).toBe(
      "(together, \u201cMindmaker\u201d, \u201cwe\u201d)",
    );
    expect(curly("the 'price' field")).toBe("the \u2018price\u2019 field");
  });
  it("changes nothing else", () => {
    expect(curly("Price is a band. 0.7 of 20.")).toBe("Price is a band. 0.7 of 20.");
  });
});
