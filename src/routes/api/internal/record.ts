import { createFileRoute } from "@tanstack/react-router";
import { orUnavailable } from "@/lib/api/unavailable";

// The daily record job in legibility-worker, and nobody else. GET says which days are held and
// which pages people asked about. POST hands over one sealed day. The job shows GitHub's signed
// note; there is no password to leak.
const forTheJob = (answer: (request: Request) => Promise<Response>) =>
  orUnavailable(async ({ request }) => {
    const { isRecordJob } = await import("@/lib/api/github-note.server");
    if (!(await isRecordJob(request.headers.get("authorization"))))
      return Response.json(
        { error: "unauthorized" },
        { status: 401, headers: { "cache-control": "no-store" } },
      );
    return answer(request);
  });

export const Route = createFileRoute("/api/internal/record")({
  server: {
    handlers: {
      GET: forTheJob(async () => (await import("@/lib/api/kept-day.server")).recordState()),
      POST: forTheJob(async (request) =>
        (await import("@/lib/api/kept-day.server")).keepDay(request),
      ),
    },
  },
});
