import {
  Outlet,
  Link,
  createRootRoute,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { APP_ORIGIN, MCP_URL, API_BASE } from "@/config/product";
import { pageMeta } from "@/lib/seo";
import { buttonVariants } from "@/components/ui/button";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";

import appCss from "../styles.css?url";
import encode from "@fontsource-variable/encode-sans/files/encode-sans-latin-standard-normal.woff2?url";
import { reportError } from "../lib/error-reporting";
import { startMeasurement } from "@/lib/measurement";
import { recordLanding } from "@/lib/attribution-client";
import { AuthProvider } from "@/lib/auth";

function NotFoundComponent() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="wrap band">
        <h1 className="error-figure">404</h1>
        <h2 className="mt-8">Page not found</h2>
        <p className="lede mt-4 max-w-[38em]">
          The page you’re looking for doesn’t exist or has been moved.
        </p>
        <Link to="/" className={buttonVariants({ size: "lg", className: "mt-8" })}>
          Go home
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => {
    reportError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="wrap band">
        <h1 className="max-w-[16em]">This page didn’t load</h1>
        <p className="lede mt-6 max-w-[38em]">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className={buttonVariants({ size: "lg" })}
          >
            Try again
          </button>
          <a href="/" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Go home
          </a>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      // Site-wide defaults. Every public route overrides title, description, og:url and the
      // twitter fields through pageMeta; these cover any route that does not.
      ...pageMeta({
        title: "Legibility · Prove what a shop page showed, and when",
        description:
          "Legibility records what a shop page showed a person and an AI shopping agent, and an outside clock signs the time. Evidence for card disputes and audits.",
        path: "/",
      }),
      { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1" },
      { name: "application-name", content: "Legibility" },
      { name: "apple-mobile-web-app-title", content: "Legibility" },
      { name: "author", content: "Legibility" },
      // Browser chrome colour, matched to the page background (white). One tag only: TanStack
      // keeps a single meta per name, so a light/dark pair would silently lose one half.
      { name: "theme-color", content: "#FFFFFF" },
    ],
    // JSON-LD structured data: what Google rich results AND AI answer engines consume.
    scripts: [
      // The two small cuts of Encode Sans inside the stylesheet (src/styles.css). Asked for here,
      // before the body, they are ready for the first paint instead of the frame after it.
      {
        children: `if (document.fonts) for (const f of ["Headline", "Text"]) document.fonts.load('1em "' + f + ' Stand-in"');`,
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": "https://legibility.io/#org",
              name: "Legibility",
              url: "https://legibility.io",
              logo: {
                "@type": "ImageObject",
                url: "https://legibility.io/icon-512.png",
                width: 512,
                height: 512,
              },
              description:
                "Legibility is an independent witness of what online shops show. It records what a page showed a person and an AI shopping agent, and an outside clock signs the time, for card disputes and audits.",
            },
            {
              "@type": "WebSite",
              "@id": "https://legibility.io/#website",
              url: "https://legibility.io",
              name: "Legibility",
              inLanguage: "en-GB",
              publisher: { "@id": "https://legibility.io/#org" },
            },
            {
              "@type": "SoftwareApplication",
              "@id": "https://legibility.io/#app",
              name: "Legibility",
              provider: { "@id": "https://legibility.io/#org" },
              applicationCategory: "BusinessApplication",
              operatingSystem: "Web (REST API and MCP server)",
              url: "https://legibility.io",
              description:
                "Compares what a person can read on a shop page with what an AI shopping agent can take, then keeps a fingerprinted record signed by an outside clock. The check is free with no account. Product reads are also available over REST and MCP.",
              offers: [
                {
                  "@type": "Offer",
                  name: "Dispute check",
                  price: "0",
                  priceCurrency: "USD",
                  description: "One shop page checked and one signed evidence pack, no account",
                },
                {
                  "@type": "Offer",
                  name: "Free",
                  price: "0",
                  priceCurrency: "USD",
                  description: "1,000 trusted reads per month, no card",
                },
                {
                  "@type": "Offer",
                  name: "Starter",
                  price: "29",
                  priceCurrency: "USD",
                  description: "5,000 trusted reads per month",
                },
                {
                  "@type": "Offer",
                  name: "Growth",
                  price: "199",
                  priceCurrency: "USD",
                  description: "50,000 trusted reads per month",
                },
              ],
            },
            // The two machine surfaces, described for agents and API directories. Stated as
            // they are today. Pay per call is parked, so it is not described here.
            {
              "@type": "WebAPI",
              "@id": "https://legibility.io/#rest-api",
              name: "Legibility REST API",
              description:
                "POST /api/v1/dispute_check and GET /api/v1/evidence/<id> are free and need no key. POST /api/v1/<tool> for read_product, resolve_product, compare_products and brief_product. Product reads include confidence scores, observation time and estimated processing cost. Price and stock can be unknown or out of date. Product tools are authenticated with an lgk_ API key as a Bearer token.",
              url: API_BASE,
              documentation: "https://legibility.io/docs",
              termsOfService: "https://legibility.io/terms",
              provider: { "@id": "https://legibility.io/#org" },
            },
            {
              "@type": "WebAPI",
              "@id": "https://legibility.io/#mcp",
              name: "Legibility MCP server",
              description:
                "Model Context Protocol server (JSON-RPC 2.0 over HTTP POST, protocol 2026-07-28 and earlier) exposing dispute_check, get_evidence, read_product and resolve_product. Discovery, dispute_check and get_evidence are free and need no key. The product tools need an API key. Discovery document at /.well-known/mcp.json.",
              url: MCP_URL,
              documentation: "https://legibility.io/docs/mcp",
              termsOfService: "https://legibility.io/terms",
              provider: { "@id": "https://legibility.io/#org" },
            },
          ],
        }),
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      // Favicon set generated by scripts/build-brand-assets.ts from one drawing of the mark.
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/site.webmanifest" },
      // Machine-readable summaries for answer engines and agents.
      { rel: "alternate", type: "text/plain", title: "llms.txt", href: "/llms.txt" },
      // One face carries every word. The code face loads only where code is shown.
      { rel: "preload", href: encode, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

/**
 * Self-referencing canonical URL for the current route.
 *
 * Previously only the homepage carried a canonical tag, so every other page had none.
 * That matters here because the same content is reachable on more than one hostname
 * (apex, www, and any Vercel deployment alias), and without a canonical each host looks
 * like a separate copy to a crawler. Emitting it from the shell covers every route.
 *
 * Shape matches public/sitemap.xml exactly: "/" keeps its slash, everything else has no
 * trailing slash, so the canonical and the sitemap never disagree.
 */
function useCanonicalHref(): string {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (pathname === "/") return `${APP_ORIGIN}/`;
  return `${APP_ORIGIN}${pathname.replace(/\/+$/, "")}`;
}

function RootShell({ children }: { children: ReactNode }) {
  const canonical = useCanonicalHref();
  return (
    <html lang="en">
      <head>
        <HeadContent />
        <link rel="canonical" href={canonical} />
      </head>
      <body>
        {/* WCAG 2.4.1 Bypass Blocks. Visually hidden until focused by keyboard. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-foreground focus:px-4 focus:py-2 focus:font-bold focus:text-background"
        >
          Skip to content
        </a>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  // A2: keep the touch a page load carries (utm tags or an MCP directory), once per load.
  useEffect(() => {
    recordLanding();
    startMeasurement();
  }, []);

  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}
