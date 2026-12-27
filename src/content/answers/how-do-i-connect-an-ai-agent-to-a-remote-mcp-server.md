---
title: "How do I connect an AI agent to a remote MCP server over HTTP?"
description: "Connect to Legibility over HTTP, list the tools for free and check a barcode. The examples include the version header, API key and common errors."
published: "2026-10-21"
updated: "2026-12-26"
tags: [MCP, agents, JSON-RPC, discovery]
related:
  [
    how-can-an-ai-agent-pay-per-api-call-in-usdc,
    how-can-an-ai-agent-get-typed-product-data-from-a-url-or-barcode,
  ]
---

Send JSON-RPC 2.0 messages to `https://legibility.io/api/mcp` over HTTP POST. The current protocol has no opening handshake: each request names its version. Call `tools/list` for the tool schemas, then `tools/call` to run one. Older clients can still open with `initialize`. Listing is free. A product lookup needs an API key or an accepted testnet payment.

## Send your first request

This lists the tools in the version of 28 July 2026. The version goes in the header and in `params._meta`, and the two must match. `Mcp-Method` repeats the method.

```bash
curl -X POST https://legibility.io/api/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -H "MCP-Protocol-Version: 2026-07-28" \
  -H "Mcp-Method: tools/list" \
  -d '{"jsonrpc":"2.0","id":"list-1","method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"catalogue-check","version":"1.0"},"io.modelcontextprotocol/clientCapabilities":{}}}}'
```

For `tools/call`, also send the tool name in an `Mcp-Name` header. `server/discover` returns every version the server accepts.

## Connect with an older client

Clients built before July 2026 open with a handshake. The rest of this page uses that form, and both forms reach the same tools at the same address. Give each request a new string or safe integer `id`. The server uses that value to match your request to its response. Do not put personal details in an ID.

```bash
curl -X POST https://legibility.io/api/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"catalogue-check","version":"1.0"}}}'
```

Read `result.protocolVersion` before you continue. After a handshake, Legibility speaks `2025-11-25`, `2025-06-18` or `2025-03-26`. If you propose any other version, the server offers `2025-11-25`. Stop if your client cannot use the version returned.

## Send the notification and list the tools

Use the agreed `MCP-Protocol-Version` header for subsequent messages. Notifications have no ID. Expect HTTP 202 with no response body for this one.

```bash
curl -X POST https://legibility.io/api/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -H "MCP-Protocol-Version: 2025-11-25" \
  -d '{"jsonrpc":"2.0","method":"notifications/initialized"}'
```

List the tools and their input schemas.

```bash
curl -X POST https://legibility.io/api/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -H "MCP-Protocol-Version: 2025-11-25" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
```

## Read a barcode

Set `LEGIBILITY_API_KEY` privately as shown in the [Quickstart](/docs/quickstart). Run this request from the same shell.

```bash
curl -X POST https://legibility.io/api/mcp \
  -H "authorization: Bearer ${LEGIBILITY_API_KEY:?Set LEGIBILITY_API_KEY first}" \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -H "MCP-Protocol-Version: 2025-11-25" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"read_product","arguments":{"gtin":"8076800195057"}}}'
```

Check the HTTP status, the JSON-RPC `error` and `result.isError` first. On success, read `result.structuredContent` or the JSON text in `result.content`. A null product means no product was returned. Choose an `Idempotency-Key` before the first keyed call if your client retries. The JSON-RPC ID alone cannot prevent a second charge.

## What the server does with each message

- `initialize` returns `capabilities: { tools: {} }` and `serverInfo` naming the server.
- `notifications/initialized` is accepted with HTTP 202 and no body.
- `ping` returns an empty result, and `tools/list` returns the tools with their JSON Schemas.
- An invalid request ID returns HTTP 400 with `-32600`. An unsupported version returns HTTP 400 with `-32022` and the list of versions the server accepts. A header that disagrees with the body returns HTTP 400 with `-32020`. None of these is looked up or charged.
- `server/discover` returns the accepted versions, the server's name and short guidance.
- An unknown method returns `-32601`, with HTTP 404 in the current version. An unknown tool name or malformed version parameter returns `-32602`. Invalid JSON returns `-32700`.
- Bad tool arguments come back as a normal result with `isError: true`, so the agent sees why without the call failing at the transport level.
- Each request gets one JSON response. A notification has no response body. A GET to the endpoint returns HTTP 405 with `allow: POST`.

## Which tools are on the MCP server

Use `read_product` with exactly one of `url` or `gtin`. Use `resolve_product` with a `name` of at least two characters. Both tools accept `min_confidence`. The REST API also has `compare_products` and `brief_product`.

## Authentication and limits

A `tools/call` needs an API key sent as `Authorization: Bearer lgk_...`. Without one it returns HTTP 401 and says where to create a free key. When payments are switched on, an x402 payment in USDC sent as an `X-PAYMENT` header works in place of a key, which is explained in [how an agent pays per call](/answers/how-can-an-ai-agent-pay-per-api-call-in-usdc). Keyed calls are rate limited per plan: over the limit returns HTTP 429 with `retry-after`. A free account past its monthly quota receives HTTP 402 before any work is done. The JSON-RPC codes for these are `-32099` and `-32098` after a handshake, and `-32019` and `-32018` in the current version, which keeps the older numbers for itself.

## Finding the server in the first place

An agent or a registry can read `https://legibility.io/.well-known/mcp.json`, which states the endpoint, the transport, that discovery is free, both auth methods, and the tool list. The same facts are in plain text at [llms.txt](/llms.txt), and the reference page is [MCP and x402](/docs/mcp).

## FAQ

### Is listing the tools free?

Yes. `initialize`, `tools/list` and `ping` need no key and no payment. A keyed product call counts towards your allowance when it returns a product at confidence 0.7 or above.

### Can I use a streaming or GET connection?

No. The endpoint accepts POST only and answers each request with a single JSON response. A GET returns 405.

### Why is compare_products missing from tools/list?

It is REST only for now, as is `brief_product`. Both are available at `/api/v1` with an API key.
