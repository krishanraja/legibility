import { createFileRoute } from "@tanstack/react-router";

import { McpDocs } from "@/components/docs/McpDocs";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/docs/mcp")({
  head: () => ({
    meta: pageMeta({
      title: "MCP server · Legibility",
      description:
        "Connect an agent to Legibility over MCP: the free evidence tools, the product tools, API key auth, and the discovery manifest. Discovery is free. Pay-per-call is parked.",
      path: "/docs/mcp",
    }),
  }),
  component: McpDocs,
});
