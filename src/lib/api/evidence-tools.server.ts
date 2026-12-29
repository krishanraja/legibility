// REST and MCP entry points for the free dispute check and a kept evidence pack.
import { evidenceJson } from "./evidence-pack";
import { getCapture } from "./capture.server";
import { handleDisputeCheck } from "./dispute-check.server";

export async function readEvidencePack(id: unknown) {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id))
    return {
      status: 422 as const,
      body: {
        error: "invalid_request",
        message: "Send the evidence id from a dispute check. Example: abcdefghijklmnopqrstuv.",
      },
    };
  const row = await getCapture(id);
  if (!row)
    return {
      status: 404 as const,
      body: { error: "not_found", message: "No evidence pack has that id." },
    };
  return { status: 200 as const, body: evidenceJson(row) };
}

export async function handleEvidenceGet(id: string): Promise<Response> {
  const got = await readEvidencePack(id);
  return Response.json(got.body, {
    status: got.status,
    headers: { "cache-control": "no-store" },
  });
}

export async function handleDisputeRest(request: Request): Promise<Response> {
  return handleDisputeCheck(request);
}
