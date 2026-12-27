import { renderToString } from "react-dom/server";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  Outlet,
  RouterProvider,
  type AnyRoute,
} from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { ANSWERS } from "@/content/answers";
import { REASON_PAGE_ORDER } from "@/content/reasons";
import { FAILURE_REASONS } from "@/lib/api/readability";
import { markdownMirror, markdownMirrorResponse } from "./markdown-mirror";

// The header and footer are site chrome, the same on every page and not part of what a copy
// mirrors. Stubbed so the test needs no auth client or image assets.
vi.mock("@/components/site/SiteHeader", () => ({ SiteHeader: () => null }));
vi.mock("@/components/site/SiteFooter", () => ({ SiteFooter: () => null }));

const { Route: AnswerRoute } = await import("@/routes/answers.$slug");
const { Route: AnswersIndexRoute } = await import("@/routes/answers.index");
const { Route: ReasonRoute } = await import("@/routes/why.$reason");
const { Route: WhyIndexRoute } = await import("@/routes/why.index");

/**
 * The no-cloaking proof. Each Markdown copy is checked against the page people see: the real
 * route component is server-rendered, its text is extracted, and every word of the copy must
 * appear in the page in the same order. A copy that added a sentence, dropped into a different
 * order, or said something the page does not, fails here.
 */

const root = createRootRoute({ component: Outlet });
// What routeTree.gen.ts does for these four file routes, without loading every other route.
const attach = (route: { update: (o: never) => unknown }, path: string) =>
  route.update({ id: path, path, getParentRoute: () => root } as never) as AnyRoute;
const routeTree = root.addChildren([
  attach(AnswersIndexRoute, "/answers/"),
  attach(AnswerRoute, "/answers/$slug"),
  attach(WhyIndexRoute, "/why/"),
  attach(ReasonRoute, "/why/$reason"),
]);

async function pageText(path: string): Promise<string> {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    isServer: true,
  });
  await router.load();
  const html = renderToString(<RouterProvider router={router} />);
  const main = html.slice(html.indexOf("<main"), html.lastIndexOf("</main>"));
  expect(main.length, `${path} rendered no <main>`).toBeGreaterThan(100);
  return main
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** The words a reader sees in a Markdown copy: syntax, list markers and link targets removed. */
function markdownText(md: string): string {
  let inCode = false;
  return md
    .split("\n")
    .flatMap((line) => {
      if (/^```/.test(line)) {
        inCode = !inCode;
        return [];
      }
      if (inCode) return [line];
      return [line.replace(/^\s*\d+\.\s+/, "").replace(/\]\([^)\s]+\)/g, "]")];
    })
    .join("\n");
}

const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** Index in `page` of the first word of `copy` that is missing or out of order, else -1. */
function firstMismatch(copy: string[], page: string[]): number {
  let j = 0;
  for (let i = 0; i < copy.length; i++) {
    while (j < page.length && page[j] !== copy[i]) j++;
    if (j === page.length) return i;
    j++;
  }
  return -1;
}

async function expectMirrors(path: string, md: string) {
  const copy = words(markdownText(md));
  const page = words(await pageText(path));
  expect(copy.length).toBeGreaterThan(10);
  const at = firstMismatch(copy, page);
  expect(at, `${path}.md diverges from the page at "${copy.slice(at, at + 8).join(" ")}"`).toBe(-1);
}

describe("Markdown copies carry the words the page shows, in the same order", () => {
  it.each(ANSWERS.map((a) => a.slug))("/answers/%s", async (slug) => {
    const m = markdownMirror(`/answers/${slug}.md`);
    expect(m).not.toBeNull();
    expect(m!.markdown.startsWith(`# ${ANSWERS.find((a) => a.slug === slug)!.title}\n`)).toBe(true);
    await expectMirrors(`/answers/${slug}`, m!.markdown);
  });

  it.each([...FAILURE_REASONS])("/why/%s", async (reason) => {
    const m = markdownMirror(`/why/${reason}.md`);
    expect(m).not.toBeNull();
    await expectMirrors(`/why/${reason}`, m!.markdown);
  });

  it("/answers", async () => {
    await expectMirrors("/answers", markdownMirror("/answers.md")!.markdown);
  });

  it("/why", async () => {
    await expectMirrors("/why", markdownMirror("/why.md")!.markdown);
  });

  it("the check catches a copy that says something the page does not", async () => {
    const md =
      markdownMirror("/why/js_shell.md")!.markdown + "\nA sentence only a bot would see.\n";
    const copy = words(markdownText(md));
    expect(firstMismatch(copy, words(await pageText("/why/js_shell")))).not.toBe(-1);
  });

  it("the answer copy is the post body verbatim", () => {
    for (const a of ANSWERS) {
      const md = markdownMirror(`/answers/${a.slug}.md`)!.markdown;
      expect(md).toContain(a.answer.split(" ").slice(0, 8).join(" "));
    }
  });
});

describe("markdownMirror", () => {
  it.each(["no-such-post", "constructor", "toString", "__proto__"])(
    "unknown article %s is a real 404",
    async (slug) => {
      const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: ["/answers/" + slug] }),
        isServer: true,
      });
      await router.load();
      expect(router.state.matches.map((m) => m.status)).toContain("notFound");
      expect(markdownMirror("/answers/" + slug + ".md")).toBeNull();
    },
  );
  it("has a copy for every answer, every reason and both hubs, and lists them all", () => {
    const hub = markdownMirror("/answers.md")!;
    expect(hub.canonical).toBe("https://legibility.io/answers");
    for (const a of ANSWERS) expect(hub.markdown).toContain(`/answers/${a.slug}.md)`);
    const why = markdownMirror("/why.md")!;
    expect(why.canonical).toBe("https://legibility.io/why");
    for (const r of REASON_PAGE_ORDER) expect(why.markdown).toContain(`/why/${r}.md)`);
  });

  it("keeps product lookup guidance separate from the six homepage outcomes", () => {
    const [home, products] = markdownMirror("/why.md")!.markdown.split(
      "## Results of a product lookup",
    );
    const productCodes = ["low_confidence", "not_a_product"];
    expect(new Set(REASON_PAGE_ORDER)).toEqual(new Set(FAILURE_REASONS));
    expect(REASON_PAGE_ORDER).toHaveLength(8);
    for (const reason of FAILURE_REASONS) {
      const item = productCodes.includes(reason);
      const path = `/why/${reason}.md`;
      expect(item ? products : home).toContain(path);
      expect(item ? home : products).not.toContain(path);
      const guide = markdownMirror(path)!.markdown;
      expect(guide).toContain(item ? "/docs/api/read-product" : "/#check");
      expect(guide).not.toContain(item ? "/#check" : "/docs/api/read-product");
    }
  });

  it("returns null for anything else", () => {
    for (const p of [
      "/answers/no-such-post.md",
      "/answers/constructor.md",
      "/why/no_such_reason.md",
      "/answers",
      "/why/js_shell",
      "/index.md",
      "/answers/a/b.md",
    ]) {
      expect(markdownMirror(p), p).toBeNull();
    }
  });
});

describe("markdownMirrorResponse", () => {
  const slug = ANSWERS[0].slug;

  it("serves text/markdown with a canonical Link to the page", async () => {
    const res = markdownMirrorResponse(new Request(`https://legibility.io/answers/${slug}.md`))!;
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("link")).toBe(
      `<https://legibility.io/answers/${slug}>; rel="canonical"`,
    );
    expect(await res.text()).toBe(markdownMirror(`/answers/${slug}.md`)!.markdown);
  });

  it("is the same for every user agent", async () => {
    const plain = markdownMirrorResponse(new Request("https://legibility.io/why/blocked.md"))!;
    const bot = markdownMirrorResponse(
      new Request("https://legibility.io/why/blocked.md", { headers: { "user-agent": "GPTBot" } }),
    )!;
    expect(await bot.text()).toBe(await plain.text());
  });

  it("answers HEAD with headers only", async () => {
    const res = markdownMirrorResponse(
      new Request("https://legibility.io/why.md", { method: "HEAD" }),
    )!;
    expect(res.headers.get("content-type")).toContain("text/markdown");
    expect(await res.text()).toBe("");
  });

  it("falls through for other methods, other paths and unknown copies", () => {
    expect(
      markdownMirrorResponse(new Request("https://legibility.io/why.md", { method: "POST" })),
    ).toBeNull();
    expect(markdownMirrorResponse(new Request("https://legibility.io/why"))).toBeNull();
    expect(markdownMirrorResponse(new Request("https://legibility.io/nope.md"))).toBeNull();
  });
});
