// Ask another company's agent for its own record, first hand.
//
// A seller's report that a buyer passes on is only the buyer's word for what the seller said.
// Asked directly, with the access the buyer already has, it is the seller's own answer at a known
// time. The access is used for this one conversation and is never stored, logged or put in a
// statement. Nothing here can place, change or pay for anything: the one caller names two
// read-only tools (deal.server.ts).
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { z } from "zod";
import type { agentAddress } from "./deal-questions";
import { SERVER_INFO } from "./mcp-tools";
import { publicPost } from "./public-fetch";

const TIME_LIMIT_MS = 20_000;
const LARGEST_ANSWER = 2_000_000;

/** The other agent could not be reached, refused, or did not give a usable answer. */
export class AgentUnanswered extends Error {}

/** Every request goes to the one checked address. The optional listening stream is not opened. */
function onlyTo(address: URL, signal: AbortSignal) {
  return async (_url: string | URL, init?: RequestInit) => {
    if (init?.method !== "POST") return new Response(null, { status: 405 });
    const answer = await publicPost(address, String(init.body), {
      headers: init.headers,
      signal,
    });
    if (!answer.body) return answer;
    let left = LARGEST_ANSWER;
    const bounded = answer.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(part, out) {
          left -= part.byteLength;
          if (left < 0) out.error(new AgentUnanswered("The seller's answer is too large."));
          else out.enqueue(part);
        },
      }),
    );
    return new Response(bounded, { status: answer.status, headers: answer.headers });
  };
}

type Question = { tool: string; ask: Record<string, unknown> };

/** Put each question to the agent, in order, and return its answers as it gave them. */
export async function askAgent(
  { url, token }: z.infer<typeof agentAddress>,
  questions: Question[],
): Promise<unknown[]> {
  const address = new URL(url);
  const { name, version } = SERVER_INFO;
  const client = new Client({ name, version }, { versionNegotiation: { mode: "auto" } });
  const signal = AbortSignal.timeout(TIME_LIMIT_MS);
  try {
    await client.connect(
      new StreamableHTTPClientTransport(address, {
        fetch: onlyTo(address, signal),
        requestInit: { headers: token ? { authorization: `Bearer ${token}` } : {} },
      }),
      { signal },
    );
    const answers: unknown[] = [];
    for (const { tool, ask } of questions) {
      const answer = await client.callTool({ name: tool, arguments: ask }, { signal });
      if (answer.isError || !answer.structuredContent)
        throw new AgentUnanswered(`The seller's agent gave no usable answer to ${tool}.`);
      answers.push(answer.structuredContent);
    }
    return answers;
  } catch (error) {
    if (error instanceof AgentUnanswered) throw error;
    // The library's message can repeat what the other side sent, so it goes no further.
    throw new AgentUnanswered("The seller's agent could not be reached, or refused the access.");
  } finally {
    await client.close();
  }
}
