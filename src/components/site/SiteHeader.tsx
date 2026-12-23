import { Menu, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AuthModal } from "@/components/auth/AuthModal";
import { useAuth } from "@/lib/auth";
import icon from "@/assets/legibility-icon-site.png";
import wordmark from "@/assets/legibility-wordmark-site.png";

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

  const links = (
    <>
      {/*
        "check" first: the free verdict is the primary action of the whole site and was
        reachable only by scrolling the front page. Docs stay, one place further along,
        for the secondary audience llms.txt names.
      */}
      <a href="/#check" className="hover:text-foreground" onClick={() => setMenu(false)}>
        check a site
      </a>
      <Link to="/readability" className="hover:text-foreground" onClick={() => setMenu(false)}>
        the index
      </Link>
      <Link to="/why" className="hover:text-foreground" onClick={() => setMenu(false)}>
        the findings
      </Link>
      <Link to="/docs" className="hover:text-foreground" onClick={() => setMenu(false)}>
        docs
      </Link>
      <a href="/#pricing" className="hover:text-foreground" onClick={() => setMenu(false)}>
        pricing
      </a>
      <Link to="/docs/mcp" className="hover:text-foreground" onClick={() => setMenu(false)}>
        mcp
      </Link>
      {user ? (
        <Link
          to="/dashboard"
          onClick={() => setMenu(false)}
          className="rounded-sm border border-hairline px-3 py-1.5 text-foreground hover:border-signal hover:text-signal"
        >
          dashboard
        </Link>
      ) : (
        <button
          onClick={() => {
            setMenu(false);
            setOpen(true);
          }}
          className="min-h-11 rounded-sm bg-signal px-3 py-1.5 text-background hover:opacity-90"
        >
          sign in
        </button>
      )}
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
      className="public-header border-b border-hairline bg-background top-0 z-30"
    >
      <div className="public-header-shell mx-auto max-w-[1280px]">
        <div className="flex items-center justify-between gap-2 px-[min(1rem,5vw)] sm:px-6 py-4 font-mono text-xs">
          <Link to="/" className="flex min-w-0 items-center gap-[min(0.75rem,3vw)]">
            <img
              src={icon}
              width={256}
              height={256}
              alt=""
              aria-hidden
              className="h-auto w-[min(3.5rem,15vw)]"
            />
            {/*
            The wordmark box is deliberately smaller than the icon box. The icon is a solid
            tile whose ink fills 97% of its height; the wordmark file is a tight crop whose
            ink fills 78%. Matching the two boxes would render the letterforms taller than
            the mark. At h-10 the wordmark ink lands at ~31px against the icon's 56px, which
            is the usual 55% cap-height-to-mark ratio for a horizontal lockup.
          */}
            <img
              src={wordmark}
              width={574}
              height={166}
              alt="legibility"
              className="h-auto min-w-0 w-[min(8.65rem,42vw)]"
            />
            {/*
            Was "product data for agents", which sold the old product to the old buyer on
            every page including the one arguing the new position. The front page is written
            for a commercial owner of a catalogue; the chrome around it should not contradict
            it in the top left corner.
          */}
            <span className="public-header-description text-muted-foreground">
              machine readability
            </span>
          </Link>
          <nav className="public-header-desktop items-center gap-7 text-muted-foreground">
            {links}
          </nav>
          {/* Mobile: a hamburger toggles the same nav so sign-in, docs, pricing and mcp are reachable. */}
          <button
            type="button"
            ref={toggle}
            data-menu-toggle
            aria-controls={menu ? "site-menu" : undefined}
            aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
            className="public-menu-toggle shrink-0 h-11 w-11 items-center justify-center rounded-sm border border-hairline text-foreground"
          >
            {menu ? <X aria-hidden size={20} /> : <Menu aria-hidden size={20} />}
          </button>
        </div>
        {menu && (
          <nav
            id="site-menu"
            aria-label="Main menu"
            className="max-h-[max(8rem,calc(100dvh-5.6rem))] overflow-y-auto border-t border-hairline bg-background px-6 py-4 font-mono text-sm"
          >
            <div className="flex flex-col gap-1 text-muted-foreground [&>*]:flex [&>*]:min-h-11 [&>*]:items-center">
              {links}
            </div>
          </nav>
        )}
      </div>
      <AuthModal open={open} onOpenChange={setOpen} />
    </header>
  );
}
