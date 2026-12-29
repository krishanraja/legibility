import { createFileRoute } from "@tanstack/react-router";
import { postOnly } from "@/lib/api/http";
import { orUnavailable } from "@/lib/api/unavailable";

export const Route = createFileRoute("/api/dispute")({
  server: {
    handlers: {
      ...postOnly,
      POST: orUnavailable(async ({ request }) => {
        const { handleDisputeCheck } = await import("@/lib/api/dispute-check.server");
        return handleDisputeCheck(request);
      }),
    },
  },
});
