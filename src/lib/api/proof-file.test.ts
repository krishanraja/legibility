import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { proofFile, provedDay, type ProofRow } from "./proof-file";

const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const sale = JSON.stringify(["was £80", "ends tonight"]);
const facts = '{"products":[{"name":"Lamp"}]}';
const line = JSON.stringify({
  at: "2026-12-26T05:30:00Z",
  price: 60,
  currency: "GBP",
  was: 80,
  said: sha(facts),
  claims: sha(sale),
});
const row: ProofRow = {
  day: "2026-12-26",
  n: 3,
  shop: "shop.example",
  line,
  words: [facts, sale],
  row_list: `${sha("another page")}\n${sha(line)}\n`,
  seal: '{"day":"2026-12-26"}',
  stamp: Buffer.from("signed").toString("base64"),
  stamped_at: "2026-12-26T05:41:00+00:00",
};

/** Reads a zip back through its own index, checking every size, place and check number. */
async function unzip(file: Blob) {
  const zip = Buffer.from(await file.arrayBuffer());
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  const found: Record<string, Buffer> = {};
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    expect(zip.readUInt32LE(at)).toBe(0x02014b50);
    const size = zip.readUInt32LE(at + 24);
    const label = zip.readUInt16LE(at + 28);
    const name = zip.toString("utf8", at + 46, at + 46 + label);
    const start = zip.readUInt32LE(at + 42);
    expect(zip.readUInt32LE(start)).toBe(0x04034b50);
    expect(zip.toString("utf8", start + 30, start + 30 + label)).toBe(name);
    const body = zip.subarray(start + 30 + label, start + 30 + label + size);
    expect(zip.readUInt32LE(at + 16)).toBe(crc32(body));
    found[name] = body;
    at += 46 + label;
  }
  expect(at).toBe(end);
  return found;
}

describe("the proof a buyer takes away", () => {
  it("holds a chain anyone can follow from the page to the signature", async () => {
    const files = await unzip(proofFile("https://shop.example/lamp", [row]));
    expect(Object.keys(files)).toEqual([
      "READ-ME.txt",
      "2026-12-26/page.json",
      "2026-12-26/words-1.txt",
      "2026-12-26/words-2.txt",
      "2026-12-26/rows.txt",
      "2026-12-26/seal.json",
      "2026-12-26/seal.tsr",
    ]);
    expect(files["2026-12-26/rows.txt"].toString()).toContain(sha(files["2026-12-26/page.json"]));
    expect(files["2026-12-26/page.json"].toString()).toContain(
      sha(files["2026-12-26/words-2.txt"]),
    );
    expect(files["2026-12-26/seal.tsr"].toString()).toBe("signed");
    const note = files["READ-ME.txt"].toString();
    expect(note).toContain("Price: 60.00 GBP");
    expect(note).toContain("Earlier price the page showed: 80.00 GBP");
    expect(note).toContain("Sale words: ends tonight");
    expect(note).toContain("openssl ts -verify");
  });

  it("does not mistake the page's own data for sale words, and says when nothing was shown", async () => {
    const plain = { ...row, line: JSON.stringify({ at: "2026-12-26T05:30:00Z" }), words: [facts] };
    expect(provedDay(plain)).toMatchObject({ sale_words: [], price: null });
    expect(provedDay({ ...row, words: [facts] }).sale_words).toEqual([]);
    const files = await unzip(proofFile("https://shop.example/lamp", [plain]));
    expect(files["READ-ME.txt"].toString()).toContain("Price: none shown");
    const bare = { ...row, line: JSON.stringify({ at: "2026-12-26T05:30:00Z", price: 5 }) };
    const other = await unzip(proofFile("https://shop.example/lamp", [bare]));
    expect(other["READ-ME.txt"].toString()).toContain("Price: 5.00\n");
  });
});
