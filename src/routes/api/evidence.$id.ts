import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/evidence/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { getCapture } = await import("@/lib/api/capture.server");
        const { evidenceJson } = await import("@/lib/api/evidence-pack");
        const row = await getCapture(params.id);
        if (!row)
          return Response.json(
            { error: "not_found" },
            { status: 404, headers: { "cache-control": "no-store" } },
          );
        return Response.json(evidenceJson(row), { headers: { "cache-control": "no-store" } });
      },
    },
  },
});
