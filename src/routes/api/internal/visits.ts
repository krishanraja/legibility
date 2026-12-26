import { createFileRoute } from "@tanstack/react-router";
import { orUnavailable } from "@/lib/api/unavailable";

// The shopper's job in legibility-worker, and nobody else. POST hands over its visits. The job
// shows GitHub's signed note; there is no password to leak.
export const Route = createFileRoute("/api/internal/visits")({
  server: {
    handlers: {
      POST: orUnavailable(async ({ request }) => {
        const { isRecordJob } = await import("@/lib/api/github-note.server");
        if (!(await isRecordJob(request.headers.get("authorization"))))
          return Response.json(
            { error: "unauthorized" },
            { status: 401, headers: { "cache-control": "no-store" } },
          );
        return (await import("@/lib/api/shop-visit.server")).keepVisits(request);
      }),
    },
  },
});
