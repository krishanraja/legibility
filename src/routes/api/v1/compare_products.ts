import { createFileRoute } from "@tanstack/react-router";
import { postOnly } from "@/lib/api/http";
import { orUnavailable } from "@/lib/api/unavailable";

export const Route = createFileRoute("/api/v1/compare_products")({
  server: {
    handlers: {
      ...postOnly,
      POST: orUnavailable(async ({ request }) => {
        const { handleProduct } = await import("@/lib/api/product-route.server");
        return handleProduct(request, "compare_products");
      }),
    },
  },
});
