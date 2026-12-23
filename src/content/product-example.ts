import { DEMO_GTIN } from "@/config/product";
import type { WorkerEnvelope } from "@/lib/api/worker-result";

// A local HTTP response using two simulated providers. IDs replaced. The
// example is a snapshot for the reader, never a source of current facts.
export const BARCODE_EXAMPLE = {
  request_id: "req_example00000001",
  input: {
    gtin: DEMO_GTIN,
  },
  product: {
    title: "Spaghetti N° 5",
    brand: "Barilla",
    model: null,
    gtin: DEMO_GTIN,
    sku: null,
    mpn: null,
    category: null,
    attributes: {
      quantity: "500 g",
    },
    price: null,
    availability: "unknown",
    url: null,
    reviews: null,
  },
  field_confidence: {
    gtin: 0.9775,
    title: 0.9775,
    brand: 0.9775,
  },
  confidence: 1,
  method: "barcode",
  sources: [
    {
      method: "barcode",
      fetched_at: "2026-12-22T10:14:30.568Z",
    },
    {
      method: "barcode",
      fetched_at: "2026-12-22T10:14:30.568Z",
    },
  ],
  cost_usd: 0.008,
  cached: false,
  as_of: "2026-12-22T10:14:30.568Z",
  calibration_version: "iso-63-2026-07-05",
  legibility_id: "lg_docs00000000000000000000000",
} satisfies WorkerEnvelope;

export const MCP_EXAMPLE = {
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name: "read_product", arguments: { gtin: DEMO_GTIN } },
} as const;
