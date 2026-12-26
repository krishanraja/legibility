import { createFileRoute } from "@tanstack/react-router";
import { getOnly } from "@/lib/api/http";

// The public half of the keys Legibility signs with, so that anybody can check an answer.
export const Route = createFileRoute("/.well-known/jwks.json")({
  server: {
    handlers: {
      ...getOnly,
      GET: async () => {
        const { publicKeys } = await import("@/lib/api/signing.server");
        return Response.json(publicKeys(), {
          headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" },
        });
      },
    },
  },
});
