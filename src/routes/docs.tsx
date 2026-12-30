import { Plus } from "lucide-react";
import { useEffect, useRef } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/docs")({
  head: () => ({
    meta: pageMeta({
      title: "Docs · Legibility",
      description: "Legibility API and MCP server documentation.",
      path: "/docs",
    }),
  }),
  component: DocsLayout,
});

const sections = [
  [
    "Get started",
    [
      ["Overview", "/docs"],
      ["Quickstart", "/docs/quickstart"],
    ],
  ],
  [
    "API",
    [
      ["Evidence", "/docs/api/evidence"],
      ["read_product", "/docs/api/read-product"],
      ["resolve_product", "/docs/api/resolve-product"],
      ["Webhooks (planned)", "/docs/webhooks"],
      ["Rate limits", "/docs/rate-limits"],
      ["Errors", "/docs/errors"],
    ],
  ],
  ["Agents", [["MCP", "/docs/mcp"]]],
] as const;

function Contents() {
  return (
    <nav aria-label="Documentation" className="space-y-6">
      {sections.map(([title, pages]) => (
        <div key={title}>
          <div className="label-line mb-2">{title}</div>
          <ul className="space-y-1.5">
            {pages.map(([label, href]) => (
              <li key={href}>
                <Link
                  to={href}
                  activeOptions={{ exact: true, includeSearch: false }}
                  activeProps={{ className: "font-bold underline" }}
                  className="underline"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function DocsLayout() {
  // A requested location can still display the previous article while the
  // next route loads. Focus only after the router commits the new heading.
  const path = useRouterState({ select: (state) => state.resolvedLocation?.pathname });
  const menu = useRef<HTMLDetailsElement>(null);
  const article = useRef<HTMLElement>(null);

  function closeMenu() {
    if (!menu.current?.open) return;
    const requestedHere = menu.current.contains(document.activeElement);
    menu.current.open = false;
    if (!article.current || !requestedHere) return;
    const heading = article.current.querySelector("h1");
    const target = heading ?? article.current;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  useEffect(closeMenu, [path]);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <div className="docs-shell mx-auto max-w-[112rem]">
        <div className="docs-layout">
          <aside className="min-w-0 text-base">
            <details
              ref={menu}
              onClick={(event) => {
                if (
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.metaKey ||
                  event.altKey ||
                  event.button !== 0
                )
                  return;
                const link = event.target instanceof Element ? event.target.closest("a") : null;
                if (link?.getAttribute("aria-current") === "page") closeMenu();
              }}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || !event.currentTarget.open) return;
                event.preventDefault();
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }}
              className="docs-compact disclosure !border-t-0 border-b-[3px] border-ink open:pb-4"
            >
              <summary>
                Docs menu
                <Plus aria-hidden strokeWidth={3} strokeLinecap="square" />
              </summary>
              <Contents />
            </details>
            <div className="docs-desktop">
              <Contents />
            </div>
          </aside>
          <main ref={article} id="main-content" className="prose-editorial min-w-0 max-w-[56rem]">
            <Outlet />
          </main>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}
