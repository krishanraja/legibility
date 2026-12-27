import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
import { Pick } from "./ShopperMarks";
import { RecordSheet, ShopList, WIDE, type ListHead } from "./ShopperRecord";
import { Agents, Count, LimitsBand, PageFooter, Paid, TopBar } from "./ShopperSections";
import "./shopper.css";

/**
 * The front page that shows where our own AI shopper stopped.
 *
 * It opens on one real visit told step by step, with the totals and the limits beside it, and the
 * main thing a reader does is type or pick a shop and read its record. The result of a lookup
 * always stands beside or under the control the reader used. Every figure and every shop's name
 * comes from the answers the server sent: none is written in this repository. The words and the
 * counts are worked out in src/lib/shopper-view.ts, where they are tested.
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
    <div className="shopper-page">
      {visits.length > 0 ? <Visits visits={visits} limits={limits} /> : <NoVisits />}
    </div>
  );
}

/** The honest page for the time before the shopper has been anywhere. */
function NoVisits() {
  return (
    <>
      <TopBar parts={false} />
      <main id="main-content" className="wrap empty">
        <h1>The shopper has not visited any shop yet.</h1>
        <p>
          Legibility sends an AI shopper to online shops and records, step by step, where it could
          and could not get on with buying. This page will show each visit once there is one to
          show.
        </p>
      </main>
      <PageFooter visits={[]} />
    </>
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

/** Put the shop in the address, so the address can be shared and opens on the same record. */
function remember(shop: string | null) {
  const to = shop
    ? `#shop=${encodeURIComponent(shop)}`
    : window.location.pathname + window.location.search;
  window.history.replaceState(window.history.state, "", to);
}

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
    if (top < 0) {
      move = top - 12;
    } else if (bottom > window.innerHeight - 8) {
      move = bottom - window.innerHeight + 24;
      if (how.from && !window.matchMedia(WIDE).matches)
        move = Math.max(move, how.from.getBoundingClientRect().top - 12);
      move = Math.min(move, top - 12);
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
    [isExample, visits.length],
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
    [first.shop, showVisit, visits],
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
      <TopBar />
      <main id="main-content">
        <section className="hero wrap" id="read" aria-labelledby="h-top">
          <div className="hero-grid">
            <div className="intro">
              <h1 id="h-top" ref={heading}>
                An AI shopper went to {shopsWords(visits.length)}. This is where it stopped.
              </h1>
              <p className="lede">{totalsSentence(visits)}</p>
              {(short.length > 0 || limits.length > 0) && (
                <p className="brief">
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
              <form className="lookup" ref={form} onSubmit={submit} noValidate>
                <label className="label" htmlFor="shop-input">
                  Type your shop’s address
                </label>
                <div className="lookup-row">
                  <input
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
                  <button type="submit">Read its record</button>
                </div>
                <datalist id="shop-list">
                  {visits.map((v) => (
                    <option key={v.shop} value={v.shop} />
                  ))}
                </datalist>
                <p className="hint" id="lookup-hint" role="status">
                  {hint}
                </p>
              </form>
              <p className="picks-cap">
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
              <noscript>
                <p className="hint">
                  Without JavaScript this page shows one record, the visit to {first.shop}.
                </p>
              </noscript>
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
          <p className="sr" role="status" aria-live="polite">
            {said}
          </p>
        </section>

        {limits.length > 0 && <LimitsBand limits={limits} />}
        <Count visits={visits} limits={limits} />
        <Paid steps={first.steps.map((s) => s.step)} looked={looked} />
        <Agents visits={visits} looked={looked} shown={first} />
      </main>
      <PageFooter visits={visits} />
    </>
  );
}
