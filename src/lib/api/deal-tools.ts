// The two deal checks as agent tools. Their input schemas are the ones the routes check.
import { z } from "zod";
import { dealQuestion, termsQuestion } from "./deal-questions";

const schema = (question: z.ZodType) => {
  const { $schema: _, ...rest } = z.toJSONSchema(question, { io: "input" });
  return { type: "object" as const, ...rest };
};
const readOnly = (title: string) => ({
  title,
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: true,
});

export const CHECK_TERMS = {
  name: "check_terms",
  title: "Check a deal's terms before the work starts",
  description:
    "Before two companies' agents start work that is paid by the unit, find what their terms leave open: whose count decides the bill, how far apart two counts may be, when the count is final, and what happens if they disagree. Reads an AdCP 3.3 advertising order, or plain lines for other trades. Returns the open points and the terms signed with the time. Give that to check_deal afterwards. Nothing you send is kept.",
  inputSchema: schema(termsQuestion),
  annotations: readOnly("Check a deal's terms before the work starts"),
} as const;

export const CHECK_DEAL = {
  name: "check_deal",
  title: "Check both counts and the bill against the terms",
  description:
    "After the work, compare the seller's count, the buyer's count and the bill with the signed terms from check_terms. Returns, for each line, whether they match, do not match or cannot be told, the amount both counts support, the amount in dispute, any overcharge, and the remedies the terms list. It compares the two counts and cannot know whether either is true. The answer is signed, so the other side can check it. Nothing you send is kept.",
  inputSchema: schema(dealQuestion),
  annotations: readOnly("Check both counts and the bill against the terms"),
} as const;
