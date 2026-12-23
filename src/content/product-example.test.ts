import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { API_BASE, DEMO_GTIN, DEMO_NAME, demoCurl } from "@/config/product";
import { validateWorkerResult } from "@/lib/api/worker-result";
import { TOOLS, envelopeConforms } from "@/lib/api/mcp-tools";
import { BARCODE_EXAMPLE as example, MCP_EXAMPLE } from "./product-example";

describe("developer examples", () => {
  it("the displayed response passes the real reader at its observation time", () => {
    expect(example.input).toEqual({ gtin: DEMO_GTIN });
    expect(validateWorkerResult(example, example.input, Date.parse(example.as_of))).toEqual({
      ok: true,
      envelope: example,
    });
    expect(envelopeConforms(example)).toBe(true);
    expect(example.product.price).toBeNull();
  });
  it("the examples use the authenticated route and fail on an empty key", () => {
    for (const tool of ["read_product", "resolve_product"] as const) {
      const curl = demoCurl(undefined, tool);
      expect(curl).toContain(API_BASE + "/" + tool);
      expect(curl).toContain("LEGIBILITY_API_KEY:?");
      expect(JSON.parse(curl.split("-d '")[1].slice(0, -1))).toEqual(
        tool === "read_product" ? example.input : { name: DEMO_NAME },
      );
    }
  });
  it("the MCP example and advertised input schemas agree on selectors and limits", () => {
    const [read, resolve] = TOOLS.map((tool) => new Ajv().compile(tool.inputSchema));
    expect(TOOLS[0].name).toBe(MCP_EXAMPLE.params.name);
    const gtin = MCP_EXAMPLE.params.arguments;
    const url = { url: "https://shop.example/p" };
    expect(read(gtin)).toBe(true);
    expect(read(url)).toBe(true);
    for (const args of [
      {},
      { ...url, ...gtin },
      { gtin: 12345678 },
      { gtin: "123456789" },
      { ...url, private: "x" },
      { ...gtin, min_confidence: 1.01 },
    ]) {
      expect(read(args)).toBe(false);
    }
    expect(resolve({ name: DEMO_NAME, min_confidence: 1 })).toBe(true);
    for (const args of [
      { name: "y" },
      { name: "x".repeat(513) },
      { name: "item", min_confidence: -0.1 },
      { ...gtin, name: "item" },
    ])
      expect(resolve(args)).toBe(false);
  });
});

it("the answer hub, Quickstart and API reference describe the same successful command", () => {
  const answer = readFileSync(
    resolve(
      __dirname,
      "answers/how-can-an-ai-agent-get-typed-product-data-from-a-url-or-barcode.md",
    ),
    "utf8",
  );
  const response = answer.match(/```json\n([\s\S]*?)\n```/)?.[1];
  expect(JSON.parse(response!)).toEqual(example);
  expect(answer).toContain(demoCurl());
});
