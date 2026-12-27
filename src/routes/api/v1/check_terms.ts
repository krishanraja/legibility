import { createFileRoute } from "@tanstack/react-router";
import { postOnly } from "@/lib/api/http";
import { orUnavailable } from "@/lib/api/unavailable";

// Free. A key is needed only to have us ask the seller's agent. Answers 404 while its switch is off.
export const Route = createFileRoute("/api/v1/check_terms")({
  server: {
    handlers: {
      ...postOnly,
      POST: orUnavailable(async ({ request }) => {
        const { handleDeal } = await import("@/lib/api/deal-route.server");
        return handleDeal(request, "check_terms");
      }),
    },
  },
});
