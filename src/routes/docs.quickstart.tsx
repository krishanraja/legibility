import { createFileRoute } from "@tanstack/react-router";
import { FirstRead } from "@/components/docs/FirstRead";
import { useAuth } from "@/lib/auth";
import { pageMeta } from "@/lib/seo";
export const Route = createFileRoute("/docs/quickstart")({
  head: () => ({
    meta: pageMeta({
      title: "Quickstart \u00b7 Legibility",
      description:
        "Get a Legibility key, run a barcode lookup and check the response before using it.",
      path: "/docs/quickstart",
    }),
  }),
  component: Quickstart,
});

function Quickstart() {
  const { user } = useAuth();
  return <FirstRead signedIn={Boolean(user)} />;
}
