import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { checkSavedPage } from "./saved-page";
import { readStatement, pageStatement, sealRequest } from "./seal";
import { sampleRead } from "@/test/worker-response";

const picture = Buffer.from("made-up picture");
const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const request = sealRequest.parse({
  page: "https://shop.example/lamp",
  title: "Lamp",
  seen_at: "2026-12-25T14:59:58.000Z",
  price: null,
  was: null,
  words: [],
  files: [{ name: "screen.png", bytes: picture.length, sha256: sha(picture) }],
  tool: "legibility-button/1.0",
});
const statement = pageStatement("A".repeat(22), request, new Date("2026-12-25T15:00:00Z"));
const saved = (inside: unknown) =>
  `<!doctype html><title>x</title><script type="application/json" id="sealed-page">${typeof inside === "string" ? inside : JSON.stringify(inside)}</script>`;
const good = { statement, files: { "screen.png": picture.toString("base64") } };

describe("checking a saved file against its seal", () => {
  it("matches the file as it was saved", async () => {
    expect(await checkSavedPage(saved(good), statement)).toEqual({
      same: true,
      files: [{ name: "screen.png", ok: true }],
    });
  });

  it("names a part that was changed or taken out", async () => {
    const other = { ...good, files: { "screen.png": Buffer.from("touched").toString("base64") } };
    expect((await checkSavedPage(saved(other), statement))?.files[0].ok).toBe(false);
    expect((await checkSavedPage(saved({ ...good, files: {} }), statement))?.files[0].ok).toBe(
      false,
    );
  });

  it("knows a file from another receipt, and a file that is not ours", async () => {
    expect((await checkSavedPage(saved({ ...good, statement: "{}" }), statement))?.same).toBe(
      false,
    );
    expect(await checkSavedPage("<html></html>", statement)).toBeNull();
    expect(await checkSavedPage(saved("{"), statement)).toBeNull();
    const read = readStatement("B".repeat(22), sampleRead({ url: "https://shop.example/a" }))!;
    expect((await checkSavedPage(saved(good), read.statement))?.files).toEqual([]);
  });
});
