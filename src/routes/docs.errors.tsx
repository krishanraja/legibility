import { createFileRoute } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";
import { MCP_CODE_SHIFT, MCP_ERRORS, REST_ERRORS } from "@/content/api-reference";
import { ReferenceTable } from "@/components/ReferenceTable";

export const Route = createFileRoute("/docs/errors")({
  head: () => ({
    meta: pageMeta({
      title: "Errors · Legibility",
      description:
        "Handle rejected requests, product misses and interrupted reads over REST and MCP without spending a second read by mistake.",
      path: "/docs/errors",
    }),
  }),
  component: () => (
    <article className="space-y-6">
      <h1 className="font-display text-5xl">Errors</h1>
      <p className="text-lg text-muted-foreground">
        REST errors return JSON with a stable <span className="font-mono">error</span> code and, on
        most responses, a human-readable <span className="font-mono">message</span>. Branch on{" "}
        <span className="font-mono">error</span>, never on the message. New codes are additive.
      </p>

      <h2 className="font-display text-2xl mt-8">When a read returns no product</h2>
      <p>
        A <code>200</code> with <code>product: null</code> means no product was returned. The
        candidate may have missed your confidence threshold, or a provider may have found nothing.
        Neither proves that the product is missing from the store. A miss uses no trusted-read
        allowance. A source restriction or a verification failure has its own error code.
      </p>
      <h2 id="retry" className="font-display text-2xl mt-8">
        Retry an interrupted read
      </h2>
      <ol className="list-decimal pl-5 space-y-3">
        <li>
          Choose a fresh <code>Idempotency-Key</code> before the first keyed product call. A UUID
          works. Keep it with the tool name and input. Never use an API key or customer details
          here.
        </li>
        <li>
          If the connection drops, retry the same endpoint and input on the same account with that
          header. For <code>409 read_pending</code>, wait the number of seconds in{" "}
          <code>Retry-After</code>.
        </li>
        <li>
          For <code>409 read_recorded</code>, inspect <code>receipt.status</code>,{" "}
          <code>receipt.billable</code> and <code>receipt.request_id</code>. The server returns a
          receipt without replaying product data. Stop retrying.
        </li>
      </ol>
      <p>
        A new key starts a new operation which can count against your plan. Without a retry key,
        check Usage before sending the call again. If the first call never completed, its
        reservation can last up to 90 seconds.
      </p>

      <h2 className="font-display text-2xl mt-8">REST</h2>
      <ReferenceTable
        label="REST error codes"
        kind="errors"
        columns={["HTTP", "error", "when"]}
        rows={REST_ERRORS.map((r) => [String(r.status), String(r.error), r.when])}
      />
      <p className="text-muted-foreground">
        A <span className="font-mono">402</span> for quota also carries{" "}
        <span className="font-mono">plan</span>, <span className="font-mono">used</span>,{" "}
        <span className="font-mono">included</span> and{" "}
        <span className="font-mono">upgrade_url</span>. A <span className="font-mono">429</span>{" "}
        carries <span className="font-mono">retry-after</span>. See{" "}
        <a href="/docs/rate-limits" className="underline">
          rate limits
        </a>
        .
      </p>

      <h2 className="font-display text-2xl mt-8">MCP</h2>
      <p className="text-muted-foreground">
        <span className="font-mono">POST /api/mcp</span> speaks JSON-RPC 2.0. A{" "}
        <span className="font-mono">tools/call</span> with no API key returns HTTP{" "}
        <span className="font-mono">401</span> while pay per call is switched off. When it is on,
        the answer is HTTP <span className="font-mono">402</span> with an x402 body,{" "}
        <span className="font-mono">{"{ x402Version, error, accepts }"}</span>, and the same again
        with <span className="font-mono">settle_error</span> for an invalid payment or a confirmed
        refusal. For an unconfirmed payment, check the code below before retrying. Check for tool
        failures even on HTTP 200. Invalid arguments or an unverified product can return{" "}
        <span className="font-mono">isError: true</span>. Read the error in the text content.
        Protocol and account errors use the JSON-RPC codes below. {MCP_CODE_SHIFT}
      </p>
      <ReferenceTable
        label="MCP error codes"
        kind="errors"
        columns={["HTTP", "code", "when"]}
        rows={MCP_ERRORS.map((r) => [String(r.status), String(r.code), r.when])}
      />
    </article>
  ),
});
