// The MCP revision of 28 July 2026, served beside the older ones at the same address.
//
// It has no opening handshake: every request says which version it speaks and what the client can
// do, in params._meta, and repeats the version, the method and the tool name in headers. Rules:
// https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning
import {
  DEAL_INSTRUCTIONS,
  INSTRUCTIONS,
  PROTOCOL_VERSION,
  SERVER_INFO,
  SUPPORTED_VERSIONS,
} from "./mcp-tools";

const PREFIX = "io.modelcontextprotocol/";
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;
const LIST_TTL_MS = 3_600_000;

type Params = Record<string, unknown> | undefined;
/** A request refused before anything is looked up or charged. */
export type Refusal = { code: number; message: string; data?: Record<string, unknown> };
/** Which rules the request asked for, or why it was refused. */
type Accepted = { modern: boolean; client?: unknown };
export type Era = Accepted | { refused: Refusal };

function plain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const supportedVersion = (version: unknown): version is string =>
  SUPPORTED_VERSIONS.some((known) => known === version);

const unsupported = (requested: string): Era => ({
  refused: {
    code: UNSUPPORTED_VERSION,
    message: `Unsupported MCP-Protocol-Version. Use one of: ${SUPPORTED_VERSIONS.join(", ")}.`,
    data: { supported: [...SUPPORTED_VERSIONS], requested: requested.slice(0, 32) },
  },
});
const mismatch = (header: string): Era => ({
  refused: {
    code: HEADER_MISMATCH,
    message: `Header mismatch: ${header} must be present and match the request body.`,
  },
});
const missing = (field: string): Era => ({
  refused: { code: -32602, message: `Add ${PREFIX}${field} to params._meta.` },
});

/** Messages an older client sends that carry no version of their own. */
const HANDSHAKE = /^(initialize|initialized|notifications\/.+)$/;
/** Methods the new version removed. */
export const removed = (method: string) => method === "initialize" || method === "ping";

/** A name that is not plain ASCII travels as =?base64?...?=. */
function decoded(value: string | null): string | null {
  const wrapped = value?.match(/^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/);
  return wrapped ? Buffer.from(wrapped[1], "base64").toString("utf8") : value;
}

/** Read the version from the header and the body, and apply that version's own checks. */
export function eraOf(headers: Headers, method: string, params: Params): Era {
  const header = headers.get("mcp-protocol-version");
  const meta = plain(params?._meta) ? params._meta : {};
  const stated = meta[`${PREFIX}protocolVersion`];
  if (stated === undefined) {
    if (header !== null && !supportedVersion(header)) return unsupported(header);
    return header === PROTOCOL_VERSION && !HANDSHAKE.test(method)
      ? missing("protocolVersion")
      : { modern: false };
  }
  if (typeof stated !== "string") return missing("protocolVersion");
  if (stated !== header) return mismatch("MCP-Protocol-Version");
  if (!supportedVersion(stated)) return unsupported(stated);
  if (stated !== PROTOCOL_VERSION) return { modern: false };

  if (headers.get("mcp-method") !== method) return mismatch("Mcp-Method");
  if (method === "tools/call" && decoded(headers.get("mcp-name")) !== params?.name)
    return mismatch("Mcp-Name");
  if (!plain(meta[`${PREFIX}clientCapabilities`])) return missing("clientCapabilities");
  const client = meta[`${PREFIX}clientInfo`];
  return { modern: true, client: plain(client) ? client.name : undefined };
}

/** What server/discover answers. */
export const discovery = (deals: boolean) => ({
  supportedVersions: [...SUPPORTED_VERSIONS],
  capabilities: { tools: {} },
  instructions: deals ? DEAL_INSTRUCTIONS : INSTRUCTIONS,
  ttlMs: LIST_TTL_MS,
  cacheScope: "public",
});

/** The tool list, with how long a client may keep it. */
export const cachedList = <T>(tools: T) => ({ tools, ttlMs: LIST_TTL_MS, cacheScope: "public" });

/**
 * Put one of our JSON-RPC answers into the shape this version asks for. A result says it is
 * complete and who sent it. Our own error codes sit at -32090 to -32099, a range this version
 * keeps for itself, so they move up by 80 to -32010 to -32019. A payment quote is not JSON-RPC
 * and passes through untouched.
 */
export async function modernReply(reply: Response): Promise<Response> {
  const body = (await reply.json()) as {
    jsonrpc?: string;
    result?: Record<string, unknown>;
    error?: { code: number };
  };
  let status = reply.status;
  if (body.result)
    body.result = {
      resultType: "complete",
      ...body.result,
      _meta: { [`${PREFIX}serverInfo`]: SERVER_INFO },
    };
  else if (body.jsonrpc && body.error) {
    if (body.error.code <= -32090 && body.error.code >= -32099) body.error.code += 80;
    if (body.error.code === -32601) status = 404;
    if (body.error.code === -32602 && status === 200) status = 400;
  }
  return new Response(JSON.stringify(body), { status, headers: reply.headers });
}
