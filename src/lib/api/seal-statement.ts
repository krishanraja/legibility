// Reading a sealed statement back. Kept apart from seal.ts, which needs the server, so a browser
// can read one too.
import { z } from "zod";

const statement = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("page"),
    page: z.string(),
    title: z.string(),
    seen_at: z.string(),
    received_at: z.string(),
    price: z.string().nullable(),
    was: z.string().nullable(),
    words: z.array(z.string()),
    files: z.array(z.object({ name: z.string(), bytes: z.number(), sha256: z.string() })),
    note: z.string(),
  }),
  z.object({
    kind: z.literal("read"),
    page: z.string(),
    title: z.string().nullable(),
    read_at: z.string(),
    price: z.object({ low: z.number(), high: z.number(), currency: z.string() }).nullable(),
    availability: z.string().nullable(),
    answer_sha256: z.string(),
    note: z.string(),
  }),
]);
export type Statement = z.infer<typeof statement>;
export const parseStatement = (text: string): Statement => statement.parse(JSON.parse(text));
