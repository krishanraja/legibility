import { describe, expect, it } from "vitest";
import { foundingSiteKey } from "./founding-setup.server";

const ready = {
  TURNSTILE_SITE_KEY: " site-identifier ",
  TURNSTILE_SECRET_KEY: "verification",
  EXPORT_ID_KEY: "purpose",
  SUPABASE_URL: "https://db.example",
  SUPABASE_SERVICE_ROLE_KEY: "database",
  LEGIBILITY_EXTRACTOR_URL: "https://reader.example",
  LEGIBILITY_EXTRACTOR_TOKEN: "reader",
};

describe("anonymous product test configuration", () => {
  it("exposes only the public site key", () => {
    expect(foundingSiteKey(ready)).toBe("site-identifier");
  });
  it.each(Object.keys(ready))("pauses the offer without %s", (name) => {
    for (const value of [undefined, "", "  "])
      expect(foundingSiteKey({ ...ready, [name]: value })).toBeNull();
  });
});
