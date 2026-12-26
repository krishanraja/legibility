import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publicKeys, signed } from "./api/signing.server";
import { readStatement } from "./statement";

const finding = { verdict: "matches", note: "Größe, 5 €" };
const type = "legibility-deal+jws";
beforeEach(() => {
  const { privateKey } = generateKeyPairSync("ed25519");
  const text = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  vi.stubEnv("LEGIBILITY_SIGNING_KEY", text);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("reading a signed answer in the browser", () => {
  it("accepts what our server signed", async () => {
    const token = signed(type, finding);
    const reading = await readStatement(` ${token}\n`, publicKeys().keys);
    expect(reading).toEqual({ state: "genuine", type, finding });
  });

  it("refuses an answer with one character changed, or signed with another key", async () => {
    const [head, body, mark] = signed(type, finding).split(".");
    const other = Buffer.from(JSON.stringify({ ...finding, verdict: "cannot_tell" }));
    const changed = `${head}.${other.toString("base64url")}.${mark}`;
    const { keys } = publicKeys();
    expect(await readStatement(changed, keys)).toEqual({ state: "not_ours" });
    expect(await readStatement(`${head}.${body}.!`, keys)).toEqual({ state: "not_ours" });
    expect(await readStatement(`${head}.${body}.${mark}`, [])).toEqual({ state: "not_ours" });
  });

  it("says when it is not a signed answer", async () => {
    const [head, body, mark] = signed(type, finding).split(".");
    const text = Buffer.from('"words"').toString("base64url");
    for (const token of ["", "a.b", `${head}.${body}.${mark}.more`, `${head}.%.${mark}`])
      expect((await readStatement(token, publicKeys().keys)).state).toBe("unreadable");
    for (const token of [`${text}.${body}.${mark}`, `${head}.${text}.${mark}`])
      expect((await readStatement(token, publicKeys().keys)).state).toBe("unreadable");
  });

  it("does not call an answer genuine in a browser that cannot check it", async () => {
    vi.spyOn(crypto.subtle, "importKey").mockRejectedValue(new DOMException("NotSupported"));
    const reading = await readStatement(signed(type, finding), publicKeys().keys);
    expect(reading).toEqual({ state: "unchecked", type, finding });
  });
});
