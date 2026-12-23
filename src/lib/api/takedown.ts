import * as z from "zod/mini";
import { privateReference } from "./public-reference";
import { normaliseDomainInput } from "./readability";

export const takedownErrors = {
  email: "Enter an email address, such as you@company.com.",
  url: "Enter a public domain or page address without sign-in details or private links.",
  reason: "Explain what you want us to review in up to 4,000 characters.",
  request_id: "We could not verify this request. Reload the page and try again.",
};

function publicPage(value: string) {
  if (value.includes("\0") || /[\s\\]/.test(value)) return false;
  try {
    const link = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return (
      !link.username &&
      !link.password &&
      !("error" in normaliseDomainInput(link.origin)) &&
      !privateReference(link.pathname + link.search + link.hash)
    );
  } catch {
    return false;
  }
}

export const takedown = z.strictObject({
  email: z.string().check(
    z.trim(),
    z.toLowerCase(),
    z.maxLength(254),
    z.refine((address) => !address.includes("\0")),
    z.regex(/^[^\s@]+@[^\s@.]+\.[^\s@]+$/),
  ),
  url: z.string().check(z.trim(), z.minLength(1), z.maxLength(2048), z.refine(publicPage)),
  reason: z.string().check(
    z.trim(),
    z.minLength(1),
    z.maxLength(4000),
    z.refine((text) => !text.includes("\0")),
  ),
  request_id: z.optional(z.uuidv4().check(z.toLowerCase())),
});

export function takedownReceipt(body: unknown, id: string) {
  return z.strictObject({ ok: z.literal(true), request_id: z.literal(id) }).safeParse(body).success;
}
