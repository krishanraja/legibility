// Vercel-targeted TanStack Start config. Lovable toolchain removed (was @lovable.dev/vite-tanstack-config).
// Plugin set per Vercel's TanStack Start guide: https://vercel.com/docs/frameworks/full-stack/tanstack-start
// Vercel auto-detects TanStack Start + Nitro and runs on Fluid Compute; no explicit preset needed.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { FAILURE_REASONS } from "./src/lib/api/readability";
import { loadAnswersFromDisk } from "./src/lib/answers-fs";

// Regenerate public/sitemap.xml from the real route files on every build, so it can
// never go stale: add a public page route and it appears in the sitemap automatically.
// Derives paths from src/routes/*.tsx (flat routing), excluding api, auth, dynamic,
// and layout-only routes. Runs on buildStart, so it fires however the build is invoked.
function sitemapPlugin(origin: string): Plugin {
  return {
    name: "legibility-sitemap",
    buildStart() {
      const routesDir = resolve(__dirname, "src/routes");
      const files = readdirSync(routesDir).filter(
        (f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"),
      );
      const paths = new Set<string>();
      for (const f of files) {
        const base = f.replace(/\.tsx$/, "");
        // Skip the root layout, private/auth, api, and dynamic ($param) routes.
        if (
          base === "__root" ||
          base.startsWith("_") ||
          base.startsWith("api") ||
          base.includes("$")
        )
          continue;
        // /check only leads to the front page until LEGIBILITY_VISITS is on, so it is not offered yet.
        // Take this line out on the day it opens (docs-internal/ai-shopper.md).
        if (base === "check") continue;
        // A page that asks search engines to leave it alone is not offered to them here either.
        if (/"noindex/.test(readFileSync(resolve(routesDir, f), "utf8"))) continue;
        let p = "/" + base.split(".").join("/");
        p = p.replace(/\/index$/, ""); // docs.index -> /docs, index -> ""
        if (p === "") p = "/";
        paths.add(p);
      }

      // Dynamic routes are skipped above because a $param has no single URL. /why/$reason is
      // the exception: its parameter ranges over a closed set, so every page it can produce is
      // known at build time. Expanded from FAILURE_REASONS rather than from a list kept here,
      // so adding a reason to the classifier puts its page in the sitemap and leaving one out
      // is not possible.
      for (const reason of FAILURE_REASONS) paths.add(`/why/${reason}`);

      // The answer hub. /answers/$slug ranges over the files in src/content/answers, so every
      // post is expanded here from the same files the pages render. lastmod for a post is its
      // own `updated` date, which is the date its content last changed, and /answers takes the
      // newest of them. src/content/answers/answers.test.ts fails if a post is missing here.
      const answers = loadAnswersFromDisk(__dirname);
      const answerLastmod = new Map<string, string>();
      for (const a of answers) {
        paths.add(`/answers/${a.slug}`);
        answerLastmod.set(`/answers/${a.slug}`, a.updated);
      }
      const newestAnswer = answers
        .map((a) => a.updated)
        .sort()
        .pop();
      if (newestAnswer) answerLastmod.set("/answers", newestAnswer);
      const isLegal = (p: string) => /^\/(privacy|terms|takedown)$/.test(p);
      const priority = (p: string) =>
        p === "/"
          ? "1.0"
          : isLegal(p)
            ? "0.3"
            : // The index and the failure-reason pages are the content an answer engine is
              // most likely to quote: a measured number about named sites, and eight named,
              // mechanical answers to a question people now ask assistants.
              p === "/readability" ||
                p === "/why" ||
                p.startsWith("/why/") ||
                p === "/answers" ||
                p.startsWith("/answers/")
              ? "0.9"
              : p === "/docs" || /^\/docs\/(quickstart|api)/.test(p)
                ? "0.9"
                : p.startsWith("/docs")
                  ? "0.7"
                  : "0.6";
      const changefreq = (p: string) => (isLegal(p) ? "monthly" : "weekly");

      // lastmod from the route file's real last commit date.
      //
      // Deliberately omitted rather than faked when git is unavailable (shallow clone, no
      // history, git missing). A lastmod that just says "now" on every build is worse than
      // none: crawlers learn to distrust it and then ignore it when it is genuine.
      const lastmodFor = (p: string): string | null => {
        const fromContent = answerLastmod.get(p);
        if (fromContent) return fromContent;
        const base = p === "/" ? "index" : p.slice(1).split("/").join(".");
        // An expanded dynamic page has no file of its own, so it dates from the template that
        // renders it and the content file that fills it, whichever changed later.
        const dynamic = p.startsWith("/why/")
          ? ["src/routes/why.$reason.tsx", "src/content/reasons.ts"]
          : [];
        for (const candidate of [
          `src/routes/${base}.tsx`,
          `src/routes/${base}.index.tsx`,
          ...dynamic,
        ]) {
          // What the front page says is in its own component, so it dates from whichever changed later.
          const files = p === "/" ? [candidate, "src/components/home/HomePage.tsx"] : [candidate];
          try {
            const iso = execFileSync("git", ["log", "-1", "--format=%cI", "--", ...files], {
              cwd: __dirname,
              encoding: "utf8",
              stdio: ["ignore", "pipe", "ignore"],
            }).trim();
            if (iso) return iso.slice(0, 10);
          } catch {
            /* git unavailable or path unknown; fall through and omit */
          }
        }
        return null;
      };

      const urls = [...paths].sort();
      const xml =
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        urls
          .map((p) => {
            const lastmod = lastmodFor(p);
            return (
              `  <url><loc>${origin}${p}</loc>` +
              (lastmod ? `<lastmod>${lastmod}</lastmod>` : "") +
              `<changefreq>${changefreq(p)}</changefreq>` +
              `<priority>${priority(p)}</priority></url>`
            );
          })
          .join("\n") +
        "\n</urlset>\n";
      writeFileSync(resolve(__dirname, "public/sitemap.xml"), xml);
    },
  };
}

export default defineConfig({
  plugins: [
    // @ -> src alias from tsconfig; must resolve before the framework plugins.
    tsConfigPaths(),
    // Route TanStack Start's server entry through src/server.ts (our SSR error wrapper).
    tanstackStart({
      server: { entry: "server" },
      router: { routeFileIgnorePattern: "\\.test\\.tsx?$" },
    }),
    nitro({
      // The standalone Node server negotiates static encodings from disk.
      // Leave hosted delivery to Vercel. Never compress a private API response
      // or user-specific HTML here.
      compressPublicAssets: process.env.VERCEL ? false : { gzip: true, brotli: true },
    }),
    viteReact(),
    tailwindcss(),
    sitemapPlugin("https://legibility.io"),
  ],
});
