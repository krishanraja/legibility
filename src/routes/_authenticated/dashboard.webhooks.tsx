import { createFileRoute } from "@tanstack/react-router";

import { WebhookStatus } from "@/components/docs/WebhookStatus";

export const Route = createFileRoute("/_authenticated/dashboard/webhooks")({
  component: () => (
    <div>
      <h1 className="font-display text-4xl">Webhooks</h1>
      <WebhookStatus />
    </div>
  ),
});
