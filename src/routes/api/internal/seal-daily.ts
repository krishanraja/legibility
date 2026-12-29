import { createFileRoute } from "@tanstack/react-router";
import { orUnavailable } from "@/lib/api/unavailable";

const forTheJob = orUnavailable(async ({ request }) => {
  const { isSealJob } = await import("@/lib/api/github-note.server");
  if (!(await isSealJob(request.headers.get("authorization"))))
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  const { runDailySeal } = await import("@/lib/api/daily-seal.server");
  return Response.json(await runDailySeal(), { headers: { "cache-control": "no-store" } });
});

export const Route = createFileRoute("/api/internal/seal-daily")({
  server: {
    handlers: {
      POST: forTheJob,
    },
  },
});
