import { createFileRoute } from "@tanstack/react-router";
import { postOnly } from "@/lib/api/http";
import { orUnavailable } from "@/lib/api/unavailable";

// Free. No key. Same check as POST /api/dispute, under the versioned API.
export const Route = createFileRoute("/api/v1/dispute_check")({
  server: {
    handlers: {
      ...postOnly,
      POST: orUnavailable(async ({ request }) => {
        const { handleDisputeRest } = await import("@/lib/api/evidence-tools.server");
        return handleDisputeRest(request);
      }),
    },
  },
});
