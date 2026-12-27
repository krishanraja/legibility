import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Step } from "@/practice/story";

/** "1 minute 20 seconds" into the errand. */
export function clock(seconds: number): string {
  const [m, s] = [Math.floor(seconds / 60), seconds % 60];
  const say = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (!m) return say(s, "second");
  return s ? `${say(m, "minute")} ${say(s, "second")}` : say(m, "minute");
}

/** The size the page in the frame thinks its window is, before it is scaled to fit. */
const DESK = { w: 1280, h: 800 };
const PHONE = { w: 400, h: 640 };
/** How long a page stays up while the run plays. */
const HOLD = 1700;

type Frames = { a: number; b: number | null; front: "a" | "b" };

/**
 * A finished run, played back. The bars are the run: one for each page, as wide as the time spent
 * there. The screen shows the real page as it stood then, drawn again by the same code that served
 * it, with a gold ring round whatever was waiting on it.
 */
export function Replay({
  run,
  steps,
  page,
  onPage,
}: {
  run: string;
  steps: readonly Step[];
  page: number;
  onPage: (page: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const last = steps.length - 1;
  const step = steps[page]!;

  useEffect(() => {
    if (!playing) return;
    if (page >= last) return setPlaying(false);
    const next = setTimeout(() => onPage(page + 1), HOLD);
    return () => clearTimeout(next);
  }, [playing, page, last, onPage]);

  const go = (to: number) => {
    setPlaying(false);
    onPage(Math.min(last, Math.max(0, to)));
  };
  const address = `/practice/frame?run=${encodeURIComponent(run)}&page=${page}`;
  return (
    <div className="grid gap-7">
      <div className="run-bars" style={{ "--pages": steps.length } as React.CSSProperties}>
        {steps.map((s, i) => {
          const long = Math.max(1, (steps[i + 1]?.at ?? s.at + 3) - s.at);
          const met = s.met.some((m) => m.caught) ? "caught" : s.met.length ? "stopped" : undefined;
          return (
            <i
              key={i}
              data-met={met}
              data-now={i === page || undefined}
              style={{ "--long": Math.min(40, long) } as React.CSSProperties}
            />
          );
        })}
        <input
          type="range"
          aria-label="Page of the run"
          aria-valuetext={`Page ${page + 1} of ${steps.length}: ${step.shop ? `${step.shop}, ` : ""}${step.place}`}
          min={0}
          max={last}
          value={page}
          onChange={(e) => go(Number(e.target.value))}
        />
      </div>
      <div className="replay">
        <Screen
          run={run}
          page={page}
          title={`${step.shop ? `${step.shop}, ` : ""}${step.place}, as it stood`}
        />
        <div className="now">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="gold"
              onClick={() => {
                if (page >= last) onPage(0);
                setPlaying(!playing);
              }}
            >
              {playing ? "Pause" : "Play the run"}
            </Button>
            <Button className="border-background" disabled={!page} onClick={() => go(page - 1)}>
              Back
            </Button>
            <Button
              className="border-background"
              disabled={page === last}
              onClick={() => go(page + 1)}
            >
              Next
            </Button>
          </div>
          <p className="small-print">
            Page {page + 1} of {steps.length}. {step.at ? `${clock(step.at)} in.` : "The start."}
          </p>
          <div>
            <h3 className="text-[1.625rem] leading-[1.15]">{step.place}</h3>
            {step.shop && <p className="mt-1">{step.shop}</p>}
          </div>
          {step.did.length > 0 && (
            <ul className="grid gap-1.5">
              {step.did.map((did, i) => (
                <li key={i}>{did}.</li>
              ))}
            </ul>
          )}
          {step.met.map((m) => (
            <div key={m.name} className="waiting">
              <p className="font-bold">{m.name}</p>
              <p className="mt-1">{m.what}</p>
              <p className="mt-2 font-bold">{m.how}</p>
            </div>
          ))}
          <a
            href={address}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            Open this page on its own
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * The page in its frame. Two frames take turns: the next page loads behind the one on show and is
 * brought forward once it is drawn, so a played run never blinks white.
 */
function Screen({ run, page, title }: { run: string; page: number; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ w: number; h: number; scale: number } | null>(null);
  const [frames, setFrames] = useState<Frames>({ a: page, b: null, front: "a" });

  useEffect(() => {
    const node = box.current!;
    const watch = new ResizeObserver(() => {
      const wide = node.clientWidth;
      const size = wide < 640 ? PHONE : DESK;
      setFit({ ...size, scale: wide / size.w });
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    setFrames((f) => {
      if (f[f.front] === page) return f;
      return { ...f, [f.front === "a" ? "b" : "a"]: page };
    });
  }, [page]);

  const drawn = useCallback(
    (which: "a" | "b", frame: HTMLIFrameElement) => {
      // Bring what was waiting on the page into view, since the frame itself does not scroll.
      const inside = frame.contentWindow;
      const ring = inside?.document.querySelector("[data-ring]");
      if (inside && ring && !ring.closest(".cookies, .kd-pop")) {
        // Moved from inside, because scrollIntoView would drag this page along with it.
        const { top, height } = ring.getBoundingClientRect();
        inside.scrollTo(0, inside.scrollY + top - Math.max(60, (inside.innerHeight - height) / 2));
      }
      setFrames((f) => (f[which] === page ? { ...f, front: which } : f));
    },
    [page],
  );

  return (
    <div
      ref={box}
      className="screen"
      style={{ aspectRatio: fit ? `${fit.w} / ${fit.h}` : "16 / 10" }}
    >
      {fit &&
        (["a", "b"] as const).map((which) => {
          const at = frames[which];
          if (at === null) return null;
          const front = frames.front === which;
          return (
            <iframe
              key={which}
              title={front ? title : "The next page"}
              src={`/practice/frame?run=${encodeURIComponent(run)}&page=${at}`}
              sandbox="allow-same-origin"
              tabIndex={-1}
              scrolling="no"
              aria-hidden={!front || undefined}
              data-back={front ? undefined : ""}
              width={fit.w}
              height={fit.h}
              style={{ transform: `scale(${fit.scale})` }}
              onLoad={(e) => drawn(which, e.currentTarget)}
            />
          );
        })}
    </div>
  );
}
