import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const byId = z.object({ id: z.string().max(64) });

export const readEvidence = createServerFn({ method: "GET" })
  .validator(byId)
  .handler(async ({ data }) => {
    const { getCapture } = await import("./capture.server");
    const { evidenceHtml, evidenceJson } = await import("./evidence-pack");
    const row = await getCapture(data.id);
    if (!row) return null;
    return { html: evidenceHtml(row), json: evidenceJson(row) };
  });

export const readNamedRecord = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./daily-seal.server")).namedRecord(),
);
