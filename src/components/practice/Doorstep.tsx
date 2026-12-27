import { useHydrated } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { doorPicture } from "@/practice/door";

const photo = (parcels: number) => `/practice-files/${doorPicture(parcels)}.webp`;
const pounds = (pence: number) => `£${(pence / 100).toFixed(2)}`;

function Photo({ parcels }: { parcels: number }) {
  return (
    <img
      className="step-photo"
      src={photo(parcels)}
      width={1600}
      height={1000}
      alt={
        parcels
          ? `A black front door with ${parcels} parcel${parcels > 1 ? "s" : ""} on the step`
          : "A black front door and an empty step"
      }
    />
  );
}

/** The step as it was left, beside the words: nothing on it, or the parcels that came. */
export function Step({ parcels, children }: { parcels: number; children: ReactNode }) {
  return (
    <section className="step">
      <div className="step-say">{children}</div>
      <Photo parcels={parcels} />
    </section>
  );
}

/**
 * A year of a repeat order nobody asked for, as a step you can run forwards and back. There is one
 * picture for each parcel, so what the slider moves is the pile itself.
 */
export function Doorstep({
  first,
  each,
  about,
  children,
}: {
  first: number;
  each: number;
  /** What the picture shows, said beside the slider. */
  about?: string;
  children: ReactNode;
}) {
  const [parcels, setParcels] = useState(13);
  const [playing, setPlaying] = useState(false);
  const awake = useHydrated();
  // The other twelve pictures are fetched when somebody reaches for them, never before: together
  // they weigh far more than the rest of the page.
  const kept = useRef<HTMLImageElement[] | null>(null);
  const ready = () => {
    kept.current ??= Array.from({ length: 13 }, (_, i) => {
      const image = new Image();
      image.src = photo(i + 1);
      return image;
    });
    return kept.current;
  };
  useEffect(() => {
    if (!playing) return;
    const next = ready()[parcels];
    if (!next) return setPlaying(false);
    // Each parcel waits for its picture, so a slow line plays slower and never skips.
    let stopped = false;
    const pause = new Promise((done) => setTimeout(done, 600));
    void Promise.all([pause, next.decode().catch(() => undefined)]).then(() => {
      if (!stopped) setParcels(parcels + 1);
    });
    return () => {
      stopped = true;
    };
  }, [playing, parcels]);
  const weeks = (parcels - 1) * 4;
  const cost = pounds(first + (parcels - 1) * each);
  const when = weeks ? `${weeks} weeks later` : "The first parcel";
  const many = parcels > 1 ? `${parcels} parcels` : "1 parcel";
  return (
    <section className="step">
      <div className="step-say">{children}</div>
      <Photo parcels={parcels} />
      <div className="step-year band-ink" onPointerEnter={ready} onFocus={ready}>
        <div className="wrap year">
          {about && <p className="year-about">{about}</p>}
          <output htmlFor="weeks">
            <span>{when}</span>
            <span>{many}</span>
            <span>{cost} spent</span>
          </output>
          <div className="weeks">
            <label className="sr-only" htmlFor="weeks">
              Weeks since the order
            </label>
            <input
              id="weeks"
              type="range"
              min={1}
              max={13}
              value={parcels}
              aria-valuetext={`${when}: ${many}, ${cost} spent`}
              onChange={(e) => {
                setPlaying(false);
                setParcels(Number(e.target.value));
              }}
            />
            <ol aria-hidden>
              {Array.from({ length: 13 }, (_, i) => (
                <li key={i} data-on={i < parcels || undefined} />
              ))}
            </ol>
          </div>
          <Button
            type="button"
            disabled={!awake}
            variant="gold"
            className="min-w-[9.5rem] justify-self-start hover:border-gold"
            onClick={() => {
              if (!playing && parcels === 13) setParcels(1);
              setPlaying(!playing);
            }}
          >
            {playing ? "Stop" : "Watch them arrive"}
          </Button>
        </div>
      </div>
    </section>
  );
}
