import { createFileRoute } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";

import { WebhookStatus } from "@/components/docs/WebhookStatus";

export const Route = createFileRoute("/docs/webhooks")({
  head: () => ({
    meta: pageMeta({
      title: "Webhooks · Legibility docs",
      description:
        "Webhooks are planned. Learn how to look up a product now and request notifications about price or stock changes.",
      path: "/docs/webhooks",
    }),
  }),
  component: () => (
    <article className="space-y-6">
      <h1 className="font-display text-5xl">Webhooks</h1>
      <WebhookStatus />
    </article>
  ),
});
