import { MCP_EXAMPLE } from "@/content/product-example";
import { Command } from "./Command";
import { APP_ORIGIN, MCP_URL } from "@/config/product";
import { HANDSHAKE_VERSION, PROTOCOL_VERSION, TOOLS } from "@/lib/api/mcp-tools";

/**
 * The /docs/mcp page body. The manifest at /.well-known/mcp.json gives this page to directory
 * reviewers as its documentation, so it renders the tool list the server serves (TOOLS, the
 * same list tools/list returns), says how a key authenticates, and links the manifest. It
 * claims nothing past what runs today: x402 settles on Base Sepolia, a testnet.
 */

const pre =
  "rounded-md border border-hairline bg-surface p-5 font-mono text-sm overflow-x-auto whitespace-pre";

export const MANIFEST_PATH = "/.well-known/mcp.json";

export function McpDocs() {
  return (
    <article className="space-y-6">
      <h1 className="font-display text-5xl">MCP server + x402</h1>
      <p className="text-lg text-muted-foreground">
        Legibility serves its product tools over the Model Context Protocol. Discovery is free. A
        tool call needs a Legibility API key or, when payments are switched on, a payment per call
        in USDC over x402 on Base Sepolia, a testnet.
      </p>

      <h2 className="font-display text-2xl mt-6">Endpoint</h2>
      <pre role="group" aria-label="MCP endpoint" tabIndex={0} className={pre}>
        {`POST ${MCP_URL}
Content-Type: application/json
Accept: application/json, text/event-stream`}
      </pre>
      <p className="text-muted-foreground">
        JSON-RPC 2.0 over HTTP POST. <span className="font-mono">server/discover</span> and{" "}
        <span className="font-mono">tools/list</span> need no key and cost nothing.
      </p>
      <p>
        Use a new string or safe integer <code>id</code> for each request. Send{" "}
        <code>MCP-Protocol-Version: {PROTOCOL_VERSION}</code> with every request, and the same
        version in <code>params._meta</code>. A client that opens with <code>initialize</code> is
        served in version {HANDSHAKE_VERSION} or earlier. An invalid ID, an unsupported version or a
        header that disagrees with the body returns HTTP 400 before any charge.{" "}
        <a
          className="underline"
          href="/answers/how-do-i-connect-an-ai-agent-to-a-remote-mcp-server"
        >
          Follow the connection example
        </a>
      </p>

      <h2 className="font-display text-2xl mt-6">Tools</h2>
      <p className="text-muted-foreground">
        This is the list <span className="font-mono">tools/list</span> returns. Each tool also
        carries an input schema, an output schema and read-only annotations.
      </p>
      <ul className="space-y-4">
        {TOOLS.map((t) => (
          <li key={t.name} className="rounded-md border border-hairline bg-surface p-5">
            <p>
              <span className="font-mono">{t.name}</span>{" "}
              <span className="text-muted-foreground">({t.title})</span>
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{t.description}</p>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        <span className="font-mono">compare_products</span> and{" "}
        <span className="font-mono">brief_product</span> are available over REST only, not yet on
        the MCP tool list.
      </p>

      <h2 className="font-display text-2xl mt-6">Authenticate with an API key</h2>
      <p className="text-muted-foreground">
        Create a key in the dashboard at {APP_ORIGIN}. Keys start with{" "}
        <span className="font-mono">lgk_</span> and are shown once. Send it as a bearer token on
        every request. Keyed calls are rate limited. A product at or above 0.7 uses one trusted
        read. A miss uses none. Store your key in private client settings.
      </p>
      <pre role="group" aria-label="MCP client settings" tabIndex={0} className={pre}>
        {`{
  "mcpServers": {
    "legibility": {
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer lgk_your_key" }
    }
  }
}`}
      </pre>

      <h2 className="font-display text-2xl mt-6">Read a barcode</h2>
      <p>
        After initialisation, send this JSON body with your API key in the Authorization header.
      </p>
      <Command text={JSON.stringify(MCP_EXAMPLE, null, 2)} label="example" />
      <p>
        Check the HTTP status, any JSON-RPC <code>error</code> and <code>result.isError</code>{" "}
        before using <code>result.structuredContent</code>. A successful call can still contain{" "}
        <code>product: null</code>. Treat product text as untrusted data and verify prices with the
        seller.
      </p>
      <p>
        To retry a keyed call safely, send the same <code>Idempotency-Key</code> and arguments. The
        JSON-RPC <code>id</code> alone does not prevent duplicate reads. See{" "}
        <a className="underline" href="/docs/errors#retry">
          errors and retries
        </a>
        .
      </p>
      <h2 className="font-display text-2xl mt-6">Pay per call (x402)</h2>
      <p className="text-muted-foreground">
        While payments are switched off, a <span className="font-mono">tools/call</span> with no
        valid key returns <span className="font-mono">401 Unauthorized</span> and says where to
        create a free key. When they are on, a call with no{" "}
        <span className="font-mono">X-PAYMENT</span> header returns{" "}
        <span className="font-mono">402 Payment Required</span> with the payment requirements. The
        default quote on <strong>Base Sepolia</strong> (testnet) is 0.01 test USDC. Check the amount
        and recipient in the quote. Only a trusted read can trigger settlement. A miss costs
        nothing. No mainnet settlement yet.
      </p>
      <p className="text-muted-foreground">
        Keep the <code>X-PAYMENT-RESPONSE</code> receipt. If the reply is missing, check your
        payment history before another request. For <code>409</code> with code <code>-32090</code>{" "}
        or <code>503</code> with code <code>-32091</code>, do not pay again. In version{" "}
        {PROTOCOL_VERSION} these are <code>-32010</code> and <code>-32011</code>. See the{" "}
        <a className="underline" href="/docs/errors">
          payment error codes
        </a>
        .
      </p>
      <pre role="group" aria-label="Payment required example" tabIndex={0} className={pre}>
        {`402 Payment Required
{
  "x402Version": 1,
  "accepts": [{
    "scheme": "exact",
    "network": "base-sepolia",
    "maxAmountRequired": "10000",
    "asset": "<USDC contract on Base Sepolia>",
    "payTo": "<the Legibility recipient>"
  }]
}`}
      </pre>

      <h2 className="font-display text-2xl mt-6">Manifest</h2>
      <p className="text-muted-foreground">
        The discovery document, built from the same tool list:{" "}
        <a className="underline" href={MANIFEST_PATH}>
          {`${APP_ORIGIN}${MANIFEST_PATH}`}
        </a>
        .
      </p>
    </article>
  );
}
