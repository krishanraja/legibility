import { createFileRoute } from "@tanstack/react-router";
import { getOnly } from "@/lib/api/http";
import { orUnavailable } from "@/lib/api/unavailable";

// Free and without a key. Answers 404 while its switch is off.
export const Route = createFileRoute("/api/v1/can_buy")({
  server: {
    handlers: {
      ...getOnly,
      GET: orUnavailable(async ({ request }) => {
        const { handleCanBuy } = await import("@/lib/api/shop-visit.server");
        return handleCanBuy(request);
      }),
    },
  },
});
