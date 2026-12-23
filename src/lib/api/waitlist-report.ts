import { z } from "zod";
import { observation } from "./check-history";

export const waitlistStatus = z.enum(["pending", "approved", "rejected"]);
const instant = z.iso.datetime({ offset: true });
// Verify the same evidence as the owner's history, then return just the
// fields the operator needs for a decision.
const finding = observation.transform(
  ({ id, host, checked_at, readable, failure_reason, checker_version, detail }) => ({
    id,
    host,
    checked_at,
    readable,
    failure_reason,
    checker_version,
    detail,
  }),
);

// When an embedded relationship is returned as a collection, require zero or
// one matching record. Never silently choose a different visitor's finding.
const row = z
  .strictObject({
    id: z.uuid(),
    email: z.string().min(1),
    company: z.string().nullable(),
    source: z.string().nullable(),
    status: waitlistStatus,
    created_at: instant,
    approved_at: instant.nullable(),
    check_id: z.uuid().nullable(),
    domain_checks: z.union([finding, z.array(finding).max(1), z.null()]),
  })
  .transform(({ domain_checks, ...rest }) => ({
    ...rest,
    check: Array.isArray(domain_checks) ? (domain_checks[0] ?? null) : domain_checks,
  }))
  .refine((r) => (r.check?.id ?? null) === r.check_id);

export const waitlistPage = z
  .array(row)
  .max(25)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length);
export type WaitlistRow = z.infer<typeof row>;
export type WaitlistStatus = z.infer<typeof waitlistStatus>;
