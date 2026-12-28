import { createFileRoute } from "@tanstack/react-router";

// The front page's instant check of a shop's basket setting. The rules live in
// src/lib/api/basket-setting.server.ts, which is loaded only when the route is asked.
export const Route = createFileRoute("/api/basket")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) =>
        (await import("@/lib/api/basket-setting.server")).handleBasketSetting(request),
    },
  },
});
