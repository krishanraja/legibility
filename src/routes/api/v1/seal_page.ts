import { createFileRoute } from "@tanstack/react-router";
import { postOnly } from "@/lib/api/http";
import { orUnavailable } from "@/lib/api/unavailable";

// The browser button's one call. Until Krish opens it, only Legibility's own accounts get a seal.
export const Route = createFileRoute("/api/v1/seal_page")({
  server: {
    handlers: {
      ...postOnly,
      POST: orUnavailable(async ({ request }) => {
        const { handleSealPage } = await import("@/lib/api/seal.server");
        return handleSealPage(request);
      }),
    },
  },
});
