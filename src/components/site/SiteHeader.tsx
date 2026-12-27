import { Menu, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AuthModal } from "@/components/auth/AuthModal";
import { useAuth } from "@/lib/auth";
import { Mark } from "@/components/site/Mark";
import wordmark from "@/assets/legibility-wordmark-black.png";

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const { user } = useAuth();

  useEffect(() => {
    const button = toggle.current;
    if (!menu || !button) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !button.closest("header")?.contains(event.target)) {
        setMenu(false);
      }
    };
    const layout = new ResizeObserver(() => {
      if (!button.getClientRects().length) setMenu(false);
    });
    layout.observe(button);
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      layout.disconnect();
      document.removeEventListener("pointerdown", closeOutside);
    };
  }, [menu]);

  const close = () => setMenu(false);
  const account = user ? (
    <Link to="/dashboard" onClick={close} className="site-account site-account-outline">
      Dashboard
    </Link>
  ) : (
    <button
      onClick={() => {
        setMenu(false);
        setOpen(true);
      }}
      className="site-account"
    >
      Sign in
    </button>
  );
  const links = (
    <>
      {/*
        "Check a site" first: the free verdict is the primary action of the whole site and was
        reachable only by scrolling the front page. Docs stay, one place further along,
        for the secondary audience llms.txt names.
      */}
      <a href="/#check" onClick={close}>
        Check a site
      </a>
      <Link to="/readability" onClick={close}>
        The index
      </Link>
      <Link to="/why" onClick={close}>
        The findings
      </Link>
      <Link to="/practice" onClick={close}>
        Practice
      </Link>
      <Link to="/docs" onClick={close}>
        Docs
      </Link>
      <a href="/#pricing" onClick={close}>
        Pricing
      </a>
      <Link to="/docs/mcp" onClick={close}>
        MCP
      </Link>
      {account}
    </>
  );

  return (
    <header
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (!menu || !(next instanceof HTMLElement) || event.currentTarget.contains(next)) return;
        setMenu(false);
        // After the disclosure collapses the next link may have moved under
        // the sticky bar. Only adjust the still-focused control.
        requestAnimationFrame(() => {
          if (document.activeElement === next) next.scrollIntoView({ block: "nearest" });
        });
      }}
      onKeyDown={(event) => {
        if (menu && event.key === "Escape") {
          setMenu(false);
          toggle.current?.focus();
        }
      }}
      className="public-header top-0 z-30 bg-background"
    >
      <div className="public-header-shell">
        <div className="site-bar">
          <Link to="/" className="site-brand">
            <Mark />
            {/*
              The wordmark is its own black file, made once from the master's alpha channel.
              Never tint a logo file in CSS: draw a new one. The box is 138 by 40, the
              proportion of the art, so the letters sit at about half the mark's height.
            */}
            <img src={wordmark} width={574} height={166} alt="legibility" />
          </Link>
          <nav className="public-header-desktop site-nav">{links}</nav>
          {/* On a phone the account action stays in the bar when there is room for it. */}
          <span className="site-bar-account">{account}</span>
          {/* Mobile: a hamburger toggles the same nav so sign-in, docs, pricing and mcp are reachable. */}
          <button
            type="button"
            ref={toggle}
            data-menu-toggle
            aria-controls={menu ? "site-menu" : undefined}
            aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
            className="public-menu-toggle"
          >
            {menu ? <X aria-hidden size={24} /> : <Menu aria-hidden size={24} />}
          </button>
        </div>
        {menu && (
          <nav
            id="site-menu"
            aria-label="Main menu"
            className="site-nav max-h-[max(8rem,calc(100dvh-4.5rem))] overflow-y-auto"
          >
            {links}
          </nav>
        )}
      </div>
      <AuthModal open={open} onOpenChange={setOpen} />
    </header>
  );
}
