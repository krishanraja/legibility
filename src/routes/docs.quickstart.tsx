import { createFileRoute } from "@tanstack/react-router";
import { FirstRead } from "@/components/docs/FirstRead";
import { useAuth } from "@/lib/auth";
import { pageMeta } from "@/lib/seo";
export const Route = createFileRoute("/docs/quickstart")({
  head: () => ({
    meta: pageMeta({
      title: "Quickstart \u00b7 Legibility",
      description:
        "Get an API key and make your first Legibility call in under a minute. One request turns a product URL or a barcode into a typed object with calibrated confidence.",
      path: "/docs/quickstart",
    }),
  }),
  component: Quickstart,
});

function Quickstart() {
  const { user } = useAuth();
  return <FirstRead signedIn={Boolean(user)} />;
}
