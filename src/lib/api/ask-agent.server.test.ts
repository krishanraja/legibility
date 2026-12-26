import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("./public-fetch", () => ({ publicPost: h.post }));

import { AgentUnanswered, askAgent } from "./ask-agent.server";
import { agentAddress } from "./deal-questions";

type Call = { method: string; params?: Record<string, unknown>; id?: number };
const address = { url: "https://seller.example/mcp", token: "made-up-access" };
const question = { tool: "get_media_buys", ask: { media_buy_ids: ["one"] } };

/** An outside agent with one tool. It speaks the older handshake unless told otherwise. */
function agent(call: (params: Call["params"]) => object | Response) {
  h.post.mockImplementation(async (_url: URL, body: string) => {
    const { method, params, id } = JSON.parse(body) as Call;
    if (id === undefined) return new Response(null, { status: 202 });
    const reply = (result: object) =>
      Response.json({ jsonrpc: "2.0", id, ...("code" in result ? { error: result } : { result }) });
    if (method === "initialize")
      return reply({
        protocolVersion: params!.protocolVersion as string,
        capabilities: { tools: {} },
        serverInfo: { name: "a seller", version: "1" },
      });
    if (method === "tools/call") {
      const answer = call(params);
      return answer instanceof Response ? answer : reply(answer);
    }
    return reply({ code: -32601, message: "Method not found" });
  });
}

beforeEach(() => void h.post.mockReset());

describe("asking another company's agent", () => {
  it("returns its answers in order, and sends the access only to it", async () => {
    agent((params) => ({ content: [], structuredContent: { heard: params } }));
    const second = { tool: "get_media_buy_delivery", ask: {} };
    const answers = await askAgent(address, [question, second]);
    expect(answers).toMatchObject([
      { heard: { name: "get_media_buys", arguments: question.ask } },
      { heard: { name: "get_media_buy_delivery", arguments: {} } },
    ]);
    for (const [url, , init] of h.post.mock.calls) {
      expect(String(url)).toBe(address.url);
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer made-up-access");
    }
  });

  it("sends no access when it was given none", async () => {
    agent(() => ({ content: [], structuredContent: {} }));
    await askAgent({ url: address.url }, [question]);
    expect(new Headers(h.post.mock.calls[0][2].headers).get("authorization")).toBeNull();
  });

  it.each([
    ["an error", { isError: true, content: [], structuredContent: {} }],
    ["words with no data", { content: [{ type: "text", text: "Certainly!" }] }],
  ])("does not take %s for an answer", async (_, answer) => {
    agent(() => answer);
    await expect(askAgent(address, [question])).rejects.toThrow(
      "The seller's agent gave no usable answer to get_media_buys.",
    );
  });

  it("never repeats what the other side sent, or the access", async () => {
    h.post.mockResolvedValue(new Response("made-up-access was refused", { status: 401 }));
    const error = await askAgent(address, [question]).catch((e: Error) => e);
    expect(error).toBeInstanceOf(AgentUnanswered);
    expect(String(error)).toBe(
      "Error: The seller's agent could not be reached, or refused the access.",
    );
  });

  it("stops reading an answer that is too large", async () => {
    const huge = "x".repeat(2_100_000);
    agent(() => ({ content: [], structuredContent: { huge } }));
    await expect(askAgent(address, [question])).rejects.toBeInstanceOf(AgentUnanswered);
  });

  it("takes only an https address", () => {
    expect(agentAddress.safeParse({ url: "http://seller.example/mcp" }).success).toBe(false);
    expect(agentAddress.safeParse({ url: "https://seller.example/mcp" }).success).toBe(true);
  });
});
