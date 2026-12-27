import { createFileRoute } from "@tanstack/react-router";

// The made-up shops themselves (src/practice). Plain pages, drawn without the site's own code, so
// each shop can look and behave like a different company. "Not found" while the street is shut
// (practiceKey in src/practice/pass.server.ts).
const answer = async ({ request }: { request: Request }) => {
  const { practiceKey } = await import("@/practice/pass.server");
  const key = practiceKey();
  if (!key)
    return new Response("Not found", { status: 404, headers: { "x-robots-tag": "noindex" } });
  const { serve } = await import("@/practice/serve.server");
  return serve(request, key);
};

export const Route = createFileRoute("/practice/$")({
  server: { handlers: { GET: answer, POST: answer } },
});
