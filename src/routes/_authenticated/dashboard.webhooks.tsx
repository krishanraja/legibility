import { createFileRoute } from "@tanstack/react-router";

import { WebhookStatus } from "@/components/docs/WebhookStatus";

export const Route = createFileRoute("/_authenticated/dashboard/webhooks")({
  component: () => (
    <div>
      <h1>Webhooks</h1>
      <WebhookStatus />
    </div>
  ),
});
