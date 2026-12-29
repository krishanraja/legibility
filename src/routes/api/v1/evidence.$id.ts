import { createFileRoute } from "@tanstack/react-router";
import { getOnly } from "@/lib/api/http";
import { orUnavailable } from "@/lib/api/unavailable";

export const Route = createFileRoute("/api/v1/evidence/$id")({
  server: {
    handlers: {
      ...getOnly,
      GET: orUnavailable(async ({ request }) => {
        const id = new URL(request.url).pathname.split("/").pop() ?? "";
        const { handleEvidenceGet } = await import("@/lib/api/evidence-tools.server");
        return handleEvidenceGet(id);
      }),
    },
  },
});
