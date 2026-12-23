import { z } from "zod";
import { consistentCheck } from "./check-result";
import { HOMEPAGE_REASONS, normaliseDomainInput } from "./readability";

export const observation = z
  .strictObject({
    id: z.uuid(),
    // A null marker is a historical observation. A future checker needs an
    // explicit interpretation before this app can present its conclusions.
    checker_version: z.literal(2).nullish(),
    host: z
      .string()
      .min(1)
      .max(253)
      .refine((host) => {
        const parsed = normaliseDomainInput(host);
        return "host" in parsed && parsed.host === host;
      }),
    checked_at: z.iso
      .datetime({ offset: true })
      .refine((s) => Date.parse(s) <= Date.now())
      .transform((s) => new Date(s).toISOString()),
    readable: z.boolean(),
    failure_reason: z.enum(HOMEPAGE_REASONS).nullable(),
    method: z.enum(["jsonld", "opengraph", "none"]),
    detail: z
      .string()
      .min(1)
      .max(512)
      .regex(/^[^\r\n<>]+$/)
      .nullable(),
    http_status: z.int().min(200).max(599).nullable(),
  })
  .refine(({ failure_reason, ...fields }) =>
    consistentCheck({ ...fields, reason: failure_reason }),
  );

// A missing or contradictory join must never become an empty history or
// a positive verdict. A capture can refer to exactly one observation.
export const historyPage = z
  .array(
    z
      .strictObject({ check_id: z.uuid(), domain_checks: observation })
      .refine(({ check_id, domain_checks }) => check_id === domain_checks.id)
      .transform(({ domain_checks }) => domain_checks),
  )
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length);

export type CheckRow = z.infer<typeof observation>;
