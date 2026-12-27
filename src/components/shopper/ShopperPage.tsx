import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { BuyAnswer } from "@/lib/api/shop-visit";
import {
  examplesOf,
  findShop,
  numberWord,
  picksCaption,
  shopsWords,
  shortLimits,
  totalsSentence,
  verdictText,
  visitsOf,
  type Looked,
  type Visit,
} from "@/lib/shopper-view";
import { SubmitAction } from "@/components/SubmitAction";
import { Barcode } from "@/components/site/Barcode";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Input } from "@/components/ui/input";
import { Pick } from "./ShopperMarks";
import { RecordSheet, ShopList, WIDE, type ListHead } from "./ShopperRecord";
import { About, Agents, Count, LimitsBand, Paid } from "./ShopperSections";
import "./shopper.css";

/**
 * The front page that shows where our own AI shopper stopped.
 *
 * It opens on one real visit told step by step, with the totals and the limits beside it, and the
 * main thing a reader does is type or pick a shop and read its record. The result of a lookup
 * always stands beside or under the control the reader used. Every figure and every shop's name
 * comes from the answers the server sent: none is written in this repository. The words and the
 * counts are worked out in src/lib/shopper-view.ts, where they are tested. The look is the site's
 * own (docs-internal/design.md): its header and footer, its bands, its one gold action.
 */
export function ShopperPage({
  answers,
  limits,
}: {
  answers: readonly BuyAnswer[];
  limits: readonly string[];
}) {
  const visits = useMemo(() => visitsOf(answers), [answers]);
  return (
    <div className="shopper-page min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content">
        {visits.length > 0 ? <Visits visits={visits} limits={limits} /> : <NoVisits />}
        <About visits={visits} />
      </main>
      <SiteFooter />
    </div>
  );
}

/** The honest page for the time before the shopper has been anywhere. */
function NoVisits() {
  return (
    <section>
      <Barcode text="legibility.io" letters className="barcode-hero" />
      <div className="wrap hero">
        <h1>The shopper has not visited any shop yet.</h1>
        <p className="lede mt-6 max-w-[38rem]">
          This page will show each visit once there is one to show.
        </p>
      </div>
    </section>
  );
}

/** What the record area holds: one shop's record, or the list of every shop under a heading. */
type Shown = { kind: "visit"; shop: string } | ListHead;

/** How to bring a new result into view once it is drawn. */
interface Reveal {
  /** The control the reader used, kept in view above the result on a narrow screen. */
  from?: HTMLElement | null;
  /** Move the keyboard to the result. */
  focus?: boolean;
}

const SHARED = /^#shop=(.+)$/;

function Visits({ visits, limits }: { visits: Visit[]; limits: readonly string[] }) {
  const examples = useMemo(() => examplesOf(visits), [visits]);
  const first = examples[0]!;
  const byShop = useMemo(() => new Map(visits.map((v) => [v.shop, v])), [visits]);

  // The server and the browser both start from the first example, so they draw the same page.
  const [shown, setShown] = useState<Shown>({ kind: "visit", shop: first.shop });
  // What the reader last looked up. The paid frame and the agent's answer follow it.
  const [lookedUp, setLookedUp] = useState<{ shop: string } | null>(null);
  const [hint, setHint] = useState("");
  const [said, setSaid] = useState("");

  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reveal = useRef<Reveal | null>(null);
  const navigate = useNavigate();

  // Put the shop in the address, so the address can be shared and opens on the same record. The
  // router is told not to move the page: left alone, it goes back to the top on every change.
  const remember = useCallback(
    (shop: string | null) =>
      void navigate({
        to: ".",
        hash: shop ? `shop=${encodeURIComponent(shop)}` : "",
        replace: true,
        resetScroll: false,
        hashScrollIntoView: false,
      }),
    [navigate],
  );

  const visit = shown.kind === "visit" ? (byShop.get(shown.shop) ?? first) : null;
  const looked: Looked = !lookedUp
    ? { kind: "none" }
    : byShop.has(lookedUp.shop)
      ? { kind: "visit", visit: byShop.get(lookedUp.shop)! }
      : { kind: "unvisited", shop: lookedUp.shop };
  const isExample = useCallback(
    (shop: string) => examples.some((v) => v.shop === shop),
    [examples],
  );

  // Once a new result is drawn, keep its verdict in view. Scroll only when it is out of sight,
  // and then no further than needed, so the control the reader used stays above or beside it.
  useEffect(() => {
    const how = reveal.current;
    reveal.current = null;
    const box = panel.current;
    if (!how || !box) return;
    const top = box.getBoundingClientRect().top;
    const head = box.querySelector<HTMLElement>("#verdict-head");
    const bottom = head ? head.getBoundingClientRect().bottom : top + 80;
    let move = 0;
    // The site's bar stays at the top of the screen, except in a short window.
    const bar = document.querySelector<HTMLElement>(".public-header");
    const clear = (bar && getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0) + 12;
    if (top < clear) {
      move = top - clear;
    } else if (bottom > window.innerHeight - 8) {
      move = bottom - window.innerHeight + 24;
      if (how.from && !window.matchMedia(WIDE).matches)
        move = Math.max(move, how.from.getBoundingClientRect().top - clear);
      move = Math.min(move, top - clear);
    }
    if (move) window.scrollTo({ top: Math.max(0, window.scrollY + move), behavior: "instant" });
    if (how.focus) head?.focus({ preventScroll: true });
  }, [shown]);

  const showVisit = useCallback(
    (found: Visit, how: Reveal & { typed?: boolean; keep?: boolean }) => {
      reveal.current = how;
      setShown({ kind: "visit", shop: found.shop });
      setLookedUp({ shop: found.shop });
      // One control always shows what is selected: a pressed example, or the address in the box.
      if (input.current) input.current.value = isExample(found.shop) ? "" : found.shop;
      setHint(how.typed ? `${found.shop} is one of the ${visits.length} shops in the trial.` : "");
      setSaid(`${found.shop}. ${verdictText(found)}`);
      if (!how.keep) remember(found.shop);
    },
    [isExample, remember, visits.length],
  );

  const ask = useCallback(
    (typed: string, how: Reveal & { typed?: boolean; keep?: boolean }) => {
      const found = findShop(visits, typed);
      if (found.kind === "empty") {
        setHint(`Type a shop\u2019s web address first, for example ${first.shop}.`);
        input.current?.focus();
        return;
      }
      if (found.kind === "found") return showVisit(found.visit, how);
      reveal.current = how;
      const words =
        found.kind === "missing"
          ? `There is no record for ${found.shop} here.`
          : `No shop of that name is among the ${visits.length} in the trial.`;
      setShown(found);
      setLookedUp({ shop: found.kind === "missing" ? found.shop : found.typed });
      setHint(words);
      setSaid(words);
      if (!how.keep) remember(null);
    },
    [first.shop, remember, showVisit, visits],
  );

  // A shared link names a shop after "#shop=". It is read once the page has loaded, never while
  // the server draws it, and again whenever the address changes.
  useEffect(() => {
    const open = () => {
      const named = SHARED.exec(window.location.hash);
      if (!named) return;
      let shop = named[1]!;
      try {
        shop = decodeURIComponent(shop);
      } catch {
        // A name that is not encoded properly is looked up as it was written.
      }
      ask(shop, { from: heading.current, keep: true });
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [ask]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // On a touch screen, move to the result so the keyboard gets out of its way.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    ask(input.current?.value ?? "", { from: form.current, focus: touch, typed: true });
    if (!touch && document.activeElement === input.current) input.current?.select();
  };

  const showAll = (from: HTMLElement | null) => {
    reveal.current = { from, focus: true };
    setShown({ kind: "all" });
    if (input.current) input.current.value = "";
    setHint("");
    setSaid(`The ${visits.length} shops in the trial are listed by outcome.`);
    remember(null);
  };

  const short = shortLimits(visits, limits);
  return (
    <>
      <section id="read" aria-labelledby="h-top">
        {/* The site's own address as a Code 128 barcode, lower here so the record is on the first
            screen. A scanner still reads it back. */}
        <Barcode text="legibility.io" letters className="barcode-hero" />
        <div className="wrap hero">
          {/* Each sentence keeps together, so a wide screen breaks between the two. */}
          <h1 id="h-top" ref={heading}>
            <span className="inline-block">An AI shopper went to {shopsWords(visits.length)}.</span>{" "}
            <span className="inline-block">This is where it stopped.</span>
          </h1>
          <div className="hero-grid">
            <div className="intro">
              <p className="lede">{totalsSentence(visits)}</p>
              {(short.length > 0 || limits.length > 0) && (
                <p className="small-print mt-3">
                  <b>Limits.</b> {short.join(" ")}{" "}
                  {limits.length > 0 && (
                    <a href="#limits">
                      {limits.length === 1
                        ? "Read the limit."
                        : `All ${numberWord(limits.length)} limits.`}
                    </a>
                  )}
                </p>
              )}
            </div>

            <section className="control" aria-label="Choose a visit to read">
              <p className="check-label">
                <label htmlFor="shop-input">Type your shop’s address</label>
              </p>
              <div className="check-joined">
                <form ref={form} onSubmit={submit} noValidate>
                  <Input
                    id="shop-input"
                    ref={input}
                    name="shop"
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={4096}
                    list="shop-list"
                    placeholder="yourshop.co.uk"
                    aria-describedby="lookup-hint"
                  />
                  <SubmitAction
                    busy={false}
                    working="Reading…"
                    noScript={`Without JavaScript this page shows one record, the visit to ${first.shop}.`}
                  >
                    Read its record
                  </SubmitAction>
                </form>
              </div>
              <datalist id="shop-list">
                {visits.map((v) => (
                  <option key={v.shop} value={v.shop} />
                ))}
              </datalist>
              <p className="hint small-print" id="lookup-hint" role="status">
                {hint}
              </p>
              <p className="picks-cap small-print">
                <span id="l-examples">{picksCaption(examples.length)}</span>{" "}
                <button
                  type="button"
                  className="linkish"
                  onClick={(e) => showAll(e.currentTarget.parentElement)}
                >
                  See the results for all {visits.length} shops
                </button>
              </p>
              <div className="examples" role="group" aria-labelledby="l-examples">
                {examples.map((v) => (
                  <Pick
                    key={v.shop}
                    visit={v}
                    words
                    pressed={shown.kind === "visit" && visit?.shop === v.shop}
                    onPick={(picked, from) => showVisit(picked, { from: from.parentElement })}
                  />
                ))}
              </div>
            </section>

            <div className="panel" id="panel" ref={panel}>
              {visit ? (
                <RecordSheet key={visit.shop} visit={visit} />
              ) : (
                <ShopList
                  visits={visits}
                  head={shown as ListHead}
                  example={first.shop}
                  onPick={(picked) => showVisit(picked, { focus: true })}
                />
              )}
            </div>
          </div>
          <p className="sr-only" role="status" aria-live="polite">
            {said}
          </p>
        </div>
      </section>

      {limits.length > 0 && <LimitsBand limits={limits} />}
      <Count visits={visits} limits={limits} />
      <Paid steps={first.steps.map((s) => s.step)} looked={looked} />
      <Agents visits={visits} looked={looked} shown={first} />
    </>
  );
}
