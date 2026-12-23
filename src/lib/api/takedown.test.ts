import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { takedown, takedownReceipt } from "./takedown";

const details = {
  email: "abc@example.test",
  url: "Workshop.Example/Size?variant=Blue",
  reason: "Wrong product.",
};

it("keeps a case-sensitive public path and accepts an idempotency ID", () => {
  const request_id = randomUUID();
  expect(takedown.parse({ ...details, email: " ABC@example.test ", request_id })).toEqual({
    ...details,
    request_id,
  });
  expect(takedown.parse(details)).toEqual(details);
  expect(takedown.parse({ ...details, url: "https://shop.example/" }).url).toBe(
    "https://shop.example/",
  );
});
it.each([
  "http://localhost/",
  "https://127.0.0.1/",
  "http://[::1]",
  "https://",
  "https://user@shop.example/",
  "https://:pass@shop.example/",
  "https://shop.example/?token=abc",
  "https://workshop.example/one?Signature=secret",
  "https://shop.example\\thing",
  "shop.example/ab\0cd",
  "not a link",
  "https://shop.example:444/",
  "file:///any",
  "javascript:alert(1)",
])("declines non-public or private input %s", (url) => {
  expect(takedown.safeParse({ ...details, url }).success).toBe(false);
});
it.each([
  { reason: "  " },
  { email: "bad" },
  { email: "bo\0b@example.com" },
  { reason: "Hi\0" },
  { reason: "x".repeat(4001) },
  { request_id: "unverified" },
  { status: "resolved" },
  { url: "x".repeat(2049) },
])("refuses malformed submissions %#", (data) =>
  expect(takedown.safeParse({ ...details, ...data }).success).toBe(false),
);
it("requires an explicit acknowledgement tied to the current submission", () => {
  const request_id = randomUUID();
  expect(takedownReceipt({ ok: true, request_id }, request_id)).toBe(true);
  for (const value of [
    null,
    { ok: true },
    { ok: false, request_id },
    { ok: true, request_id: randomUUID() },
    { ok: true, request_id, extra: true },
  ])
    expect(takedownReceipt(value, request_id)).toBe(false);
});
