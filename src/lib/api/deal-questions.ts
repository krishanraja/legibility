// What a caller sends to check_terms and check_deal. One definition: the REST routes check it, and
// the agent tools publish the same thing as their input schema (deal-tools.ts).
import { z } from "zod";
import { adcpOrder, adcpReports, orderKey } from "./deal-adcp";
import { plainReports, plainTerms } from "./deal-lines";

export const agentAddress = z.strictObject({
  url: z.url({ protocol: /^https$/ }).max(2048),
  /** The access the seller gave the buyer, sent as a bearer token. */
  token: z.string().min(1).max(8192).optional(),
});
/** The seller's own agent, and the account object the seller gave the buyer for it. */
const seller = agentAddress.extend({ account: z.record(z.string(), z.json()).optional() });
const { order, agreed } = adcpOrder.shape;
const { delivery, usage, bill } = adcpReports.shape;
const day = z.iso.date();
const either =
  "Send adcp, for an order in the advertising agents' format, or lines, for any other deal.";

export const termsQuestion = z
  .strictObject({
    adcp: z
      .union([
        z.strictObject({ order, agreed }),
        z.strictObject({ seller, media_buy_id: orderKey.shape.media_buy_id, agreed }),
      ])
      .optional()
      .describe(
        "An advertising order in AdCP 3.3 form: the confirmed order itself, or the seller agent to ask for it.",
      ),
    lines: plainTerms
      .optional()
      .describe("Any other deal, one entry for each thing bought by the unit."),
  })
  .refine((question) => !question.adcp !== !question.lines, either);

export const dealQuestion = z.strictObject({
  terms: z.string().min(1).max(100_000).describe("The signed terms check_terms gave back."),
  reports: z.union([
    z.strictObject({ adcp: adcpReports }),
    z.strictObject({
      adcp: z.strictObject({ seller, start_date: day, end_date: day, usage, bill }),
    }),
    plainReports,
  ]),
});

type Issue = z.core.$ZodIssue;
const depth = (issues: Issue[]) => Math.max(0, ...issues.map((issue) => issue.path.length));

/** The issues of the form the caller was closest to: the one that was read furthest in. */
function closest(issues: Issue[]): Issue[] {
  return issues.flatMap((issue) => {
    if (issue.code !== "invalid_union") return [issue];
    const best = issue.errors
      .map(closest)
      .reduce((a, b) => (depth(b) > depth(a) ? b : a), [{ ...issue, path: [] }]);
    return best.map((inner) => ({ ...inner, path: [...issue.path, ...inner.path] }));
  });
}

/** What to put right, naming the field. It never repeats a value, which may be an access key. */
export function whatIsWrong(error: z.ZodError): string {
  return closest(error.issues)
    .slice(0, 3)
    .map(({ path, message }) => (path.length ? `${path.join(".")}: ${message}` : message))
    .join(" ");
}
