import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOT_RULES,
  CRAWLER_INGEST_URL,
  classifyBot,
  crawlerVisit,
  findWaitUntil,
  isCountedPath,
  reportCrawlerVisit,
} from "./crawler-visits";

const req = (url: string, ua: string | null, method = "GET") =>
  new Request(url, { method, headers: ua === null ? {} : { "user-agent": ua } });

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("classifyBot", () => {
  const cases: Array<[string, string]> = [
    ["Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)", "oai-searchbot"],
    ["Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)", "chatgpt-user"],
    ["Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)", "gptbot"],
    ["Mozilla/5.0 (compatible; Claude-SearchBot/1.0)", "claude-searchbot"],
    ["Mozilla/5.0 (compatible; Claude-User/1.0)", "claude-user"],
    ["Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)", "claudebot"],
    ["Mozilla/5.0 (compatible; Perplexity-User/1.0)", "perplexity-user"],
    ["Mozilla/5.0 (compatible; PerplexityBot/1.0)", "perplexitybot"],
    ["Mozilla/5.0 (Linux; Android 5.0) (compatible; Bytespider; spider-feedback)", "bytespider"],
    ["Mozilla/5.0 (Macintosh) Safari/605.1.15 (Applebot/0.1)", "applebot"],
    [
      "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
      "meta-externalagent",
    ],
    ["CCBot/2.0 (https://commoncrawl.org/faq/)", "ccbot"],
    ["Mozilla/5.0 (compatible; DeepSeekBot/1.0)", "deepseekbot"],
    ["Mozilla/5.0 (compatible; xAI-Bot/1.0)", "xai"],
    ["Mozilla/5.0 (compatible; GrokBot/1.0)", "xai"],
    ["Mozilla/5.0 (compatible; MistralAI-User/1.0)", "mistral"],
    ["DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)", "duckassist"],
  ];

  it.each(cases)("%s -> %s", (ua, slug) => {
    expect(classifyBot(ua)).toBe(slug);
  });

  it("covers every slug in the contract table", () => {
    const seen = new Set(cases.map(([, s]) => s));
    for (const [slug] of BOT_RULES) expect(seen.has(slug), slug).toBe(true);
  });

  it("matches case-insensitively", () => {
    expect(classifyBot("gptbot/1.0")).toBe("gptbot");
    expect(classifyBot("CLAUDEBOT")).toBe("claudebot");
  });

  it("checks in contract order, first match wins", () => {
    expect(classifyBot("OAI-SearchBot ChatGPT-User GPTBot")).toBe("oai-searchbot");
    expect(classifyBot("ChatGPT-User GPTBot")).toBe("chatgpt-user");
    expect(classifyBot("Claude-SearchBot ClaudeBot")).toBe("claude-searchbot");
    expect(classifyBot("Perplexity-User PerplexityBot")).toBe("perplexity-user");
  });

  it("returns null for people, other bots, and no user agent", () => {
    expect(classifyBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36")).toBe(
      null,
    );
    expect(classifyBot("Googlebot/2.1")).toBe(null);
    expect(classifyBot("Google-Extended")).toBe(null);
    expect(classifyBot("")).toBe(null);
    expect(classifyBot(null)).toBe(null);
    expect(classifyBot(undefined)).toBe(null);
  });
});

describe("isCountedPath", () => {
  it("counts pages and .md and .txt files", () => {
    for (const p of ["/", "/why", "/answers/x", "/answers/x.md", "/llms.txt", "/why.MD"]) {
      expect(isCountedPath(p), p).toBe(true);
    }
  });

  it("never counts the API, assets, images, fonts, scripts or styles", () => {
    for (const p of [
      "/api",
      "/api/mcp",
      "/api/v1/read_product",
      "/assets/index-abc.js",
      "/_build/x",
      "/og.png",
      "/favicon.ico",
      "/font.woff2",
      "/app.js",
      "/styles.css",
      "/sitemap.xml",
    ]) {
      expect(isCountedPath(p), p).toBe(false);
    }
  });
});

describe("crawlerVisit", () => {
  it("returns host, path and bot only", () => {
    const v = crawlerVisit(req("https://Legibility.io:443/why/js_shell?utm=x#y", "GPTBot/1.0"));
    expect(v).toEqual({ host: "legibility.io", path: "/why/js_shell", bot: "gptbot" });
  });

  it("drops the port and lowercases the host", () => {
    const v = crawlerVisit(req("http://WWW.Legibility.IO:8080/", "ClaudeBot"));
    expect(v).toEqual({ host: "www.legibility.io", path: "/", bot: "claudebot" });
  });

  it("caps the path at 300 characters", () => {
    const v = crawlerVisit(req(`https://legibility.io/${"a".repeat(400)}`, "CCBot"));
    expect(v?.path).toHaveLength(300);
  });

  it("counts HEAD as well as GET, and nothing else", () => {
    expect(crawlerVisit(req("https://legibility.io/", "GPTBot", "HEAD"))?.bot).toBe("gptbot");
    expect(crawlerVisit(req("https://legibility.io/", "GPTBot", "POST"))).toBe(null);
  });

  it("returns null for a person or an uncounted path", () => {
    expect(crawlerVisit(req("https://legibility.io/", "Mozilla/5.0 Chrome"))).toBe(null);
    expect(crawlerVisit(req("https://legibility.io/", null))).toBe(null);
    expect(crawlerVisit(req("https://legibility.io/api/mcp", "GPTBot"))).toBe(null);
  });
});

describe("reportCrawlerVisit", () => {
  afterEach(() => vi.restoreAllMocks());

  const bot = () => req("https://legibility.io/answers/x.md?q=1", "PerplexityBot/1.0");

  it("does nothing when AEO_CRAWLER_TOKEN is unset", async () => {
    const f = vi.fn();
    const w = vi.fn();
    reportCrawlerVisit(bot(), { env: {}, fetch: f, waitUntil: w });
    await flush();
    expect(f).not.toHaveBeenCalled();
    expect(w).not.toHaveBeenCalled();
  });

  it("does nothing for a request that is not a counted visit", async () => {
    const f = vi.fn();
    reportCrawlerVisit(req("https://legibility.io/", "Mozilla/5.0"), {
      env: { AEO_CRAWLER_TOKEN: "t" },
      fetch: f,
    });
    await flush();
    expect(f).not.toHaveBeenCalled();
  });

  it("posts host, path and bot with the bearer token, through waitUntil", async () => {
    const f = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const w = vi.fn();
    reportCrawlerVisit(bot(), { env: { AEO_CRAWLER_TOKEN: "t" }, fetch: f, waitUntil: w });
    expect(w).toHaveBeenCalledTimes(1);
    await w.mock.calls[0][0];
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(CRAWLER_INGEST_URL);
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe("Bearer t");
    expect(init.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({
      host: "legibility.io",
      path: "/answers/x.md",
      bot: "perplexitybot",
    });
  });

  it("uses AEO_CRAWLER_URL when set", async () => {
    const f = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const w = vi.fn();
    reportCrawlerVisit(bot(), {
      env: { AEO_CRAWLER_TOKEN: "t", AEO_CRAWLER_URL: "https://ingest.example/x" },
      fetch: f,
      waitUntil: w,
    });
    await w.mock.calls[0][0];
    expect(f.mock.calls[0][0]).toBe("https://ingest.example/x");
  });

  it("swallows a rejected or throwing fetch", async () => {
    const rejects = vi.fn().mockRejectedValue(new Error("down"));
    const throws = vi.fn(() => {
      throw new Error("sync");
    });
    for (const f of [rejects, throws]) {
      const w = vi.fn();
      reportCrawlerVisit(bot(), { env: { AEO_CRAWLER_TOKEN: "t" }, fetch: f, waitUntil: w });
      await expect(w.mock.calls[0][0]).resolves.toBeUndefined();
    }
  });

  it("swallows a throwing waitUntil and works without one", async () => {
    const f = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    expect(() =>
      reportCrawlerVisit(bot(), {
        env: { AEO_CRAWLER_TOKEN: "t" },
        fetch: f,
        waitUntil: () => {
          throw new Error("no");
        },
      }),
    ).not.toThrow();
    reportCrawlerVisit(bot(), { env: { AEO_CRAWLER_TOKEN: "t" }, fetch: f });
    await flush();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("falls back to the global fetch", async () => {
    const g = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    const w = vi.fn();
    reportCrawlerVisit(bot(), { env: { AEO_CRAWLER_TOKEN: "t" }, waitUntil: w });
    await w.mock.calls[0][0];
    expect(g).toHaveBeenCalledTimes(1);
  });
});

describe("findWaitUntil", () => {
  const KEY = Symbol.for("@vercel/request-context");
  afterEach(() => {
    delete (globalThis as Record<symbol, unknown>)[KEY];
  });

  it("prefers the request's own waitUntil", () => {
    const r = { waitUntil: vi.fn() };
    const fn = findWaitUntil(r, { waitUntil: vi.fn() });
    const p = Promise.resolve();
    fn?.(p);
    expect(r.waitUntil).toHaveBeenCalledWith(p);
  });

  it("then the handler context", () => {
    const ctx = { waitUntil: vi.fn() };
    findWaitUntil({}, ctx)?.(Promise.resolve());
    expect(ctx.waitUntil).toHaveBeenCalledTimes(1);
  });

  it("then Vercel's request context", () => {
    const waitUntil = vi.fn();
    (globalThis as Record<symbol, unknown>)[KEY] = { get: () => ({ waitUntil }) };
    findWaitUntil(null, null)?.(Promise.resolve());
    expect(waitUntil).toHaveBeenCalledTimes(1);
  });

  it("returns undefined when none is offered", () => {
    expect(findWaitUntil(null, undefined)).toBeUndefined();
    (globalThis as Record<symbol, unknown>)[KEY] = { get: () => undefined };
    expect(findWaitUntil({}, {})).toBeUndefined();
  });
});
