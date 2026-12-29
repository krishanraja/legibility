// The exact text a capture seal fingerprints. Keys are written in a fixed order so the same
// capture always hashes to the same value.
import { fingerprint } from "./seal";
import type { CaptureFacts } from "./capture-facts";

export const CAPTURE_NOTE =
  "Read by Legibility from the public page. The outside clock signed this statement. It does not prove buyer consent.";

export type CaptureKind = "product" | "terms" | "returns" | "delivery" | "homepage";
export type CaptureSource = "check" | "daily" | "account";

export type CaptureStatement = {
  v: 1;
  kind: "capture";
  id: string;
  page: string;
  shop: string;
  page_kind: CaptureKind;
  source: CaptureSource;
  read_at: string;
  page_sha256: string;
  seen: CaptureFacts["seen"];
  agent: CaptureFacts["agent"];
  robots: { allowed: boolean | null; detail: string };
  worker: { used: boolean; title: string | null; price: string | null } | null;
  note: string;
};

export function captureStatement(input: Omit<CaptureStatement, "v" | "kind" | "note">): string {
  const statement: CaptureStatement = {
    v: 1,
    kind: "capture",
    id: input.id,
    page: input.page,
    shop: input.shop,
    page_kind: input.page_kind,
    source: input.source,
    read_at: input.read_at,
    page_sha256: input.page_sha256,
    seen: input.seen,
    agent: input.agent,
    robots: input.robots,
    worker: input.worker,
    note: CAPTURE_NOTE,
  };
  return JSON.stringify(statement);
}

export const captureHash = (statement: string) => fingerprint(statement);

export function parseCapture(text: string): CaptureStatement {
  const value = JSON.parse(text) as CaptureStatement;
  if (value.v !== 1 || value.kind !== "capture" || typeof value.id !== "string")
    throw new Error("Not a capture statement.");
  return value;
}
