import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const byId = z.object({ id: z.string().max(64) });

export const readEvidence = createServerFn({ method: "GET" })
  .validator(byId)
  .handler(async ({ data }) => {
    const { getCapture } = await import("./capture.server");
    const { evidenceJson } = await import("./evidence-pack");
    const row = await getCapture(data.id);
    return row ? evidenceJson(row) : null;
  });

export const readNamedRecord = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./daily-seal.server")).namedRecord(),
);
