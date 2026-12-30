import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MCP_URL } from "@/config/product";
import { CAN_BUY, OVERCLAIMS, TOOLS } from "@/lib/api/mcp-tools";
import { MANIFEST_PATH, McpDocs } from "./McpDocs";

/**
 * a10: /docs/mcp is the documentation the manifest hands directory reviewers, so it must show
 * the tool list the server really serves, say how a key authenticates, link the manifest, and
 * never claim mainnet.
 */

const html = renderToStaticMarkup(<McpDocs />);
const decoded = html
  .replace(/&quot;/g, '"')
  .replace(/&#x27;/g, "'")
  .replace(/&amp;/g, "&");

describe("/docs/mcp", () => {
  it("renders every tool tools/list serves, with its title", () => {
    expect(TOOLS.length).toBeGreaterThan(0);
    for (const t of [...TOOLS, CAN_BUY]) {
      expect(html).toContain(t.name);
      expect(html).toContain(t.title);
    }
  });

  it("says how an API key authenticates", () => {
    expect(decoded).toContain(MCP_URL);
    expect(decoded).toContain('"Authorization": "Bearer lgk_your_key"');
  });

  it("links the manifest", () => {
    expect(html).toContain(`href="${MANIFEST_PATH}"`);
    expect(MANIFEST_PATH).toBe("/.well-known/mcp.json");
  });

  it("says that pay per call is parked and offers no way to pay", () => {
    expect(html).toContain("Pay per call over x402 is parked.");
    expect(html).not.toMatch(/X-PAYMENT|mainnet/i);
    for (const re of OVERCLAIMS) expect(html, re.source).not.toMatch(re);
  });

  it("lists the free evidence tools first", () => {
    expect(html.indexOf("dispute_check")).toBeLessThan(html.indexOf("read_product"));
    expect(html).toContain("get_evidence");
    expect(html).not.toContain(String.fromCharCode(0x2014));
  });
});
