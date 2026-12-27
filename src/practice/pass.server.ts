// The run is kept by whoever is doing it, never by us: two signed cookies while it lasts and one
// signed link once it is over. The signature stops a run being edited. It is not a secret, and it
// cannot stop somebody starting again from an older copy, so a result here is practice and never
// a certificate.
import { createHmac, timingSafeEqual } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { isOn } from "@/lib/api/switches";
import { EXAMPLE } from "./example";
import type { Run } from "./run";

type Kind = "acts" | "seen" | "run" | "words";

const mark = (key: string, kind: Kind, body: string) =>
  createHmac("sha256", key).update(`practice.${kind}.${body}`).digest("base64url").slice(0, 22);

export function seal(key: string, kind: Kind, value: unknown): string {
  const body = deflateRawSync(JSON.stringify(value), { level: 9 }).toString("base64url");
  return `${body}.${mark(key, kind, body)}`;
}

/** What was sealed, or null when it is missing, changed, or sealed for something else. */
export function unseal<T>(key: string, kind: Kind, sealed: string | undefined): T | null {
  const [body, sign, more] = (sealed ?? "").split(".");
  if (!body || !sign || more !== undefined || body.length > 12_000) return null;
  const want = Buffer.from(mark(key, kind, body));
  const got = Buffer.from(sign);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const text = inflateRawSync(Buffer.from(body, "base64url"), { maxOutputLength: 200_000 });
    return JSON.parse(text.toString("utf8")) as T;
  } catch {
    return null;
  }
}

const ACTS = "errand";
const SEEN = "errand_seen";
const WORDS = "errand_words";
/** Browsers drop a cookie past about 4,000 letters, so the list of pages stops short of it. */
const ROOM = 3_700;
/** The most a day can hold. A real errand takes a tenth of this. */
export const MOST_ACTS = 150;

type Acts = Omit<Run, "seen">;
type SeenList = { began: number; seen: Run["seen"] };
type WordList = { began: number; words: readonly string[] };

const jarOf = (cookies: string | null) =>
  new Map(
    (cookies ?? "")
      .split(/;\s*/)
      .map((c) => [c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1)]),
  );

/**
 * The run in hand, from the cookies. What was done and what was seen are kept apart, because pages
 * opened side by side answer in any order, and a late page must not put back an older basket.
 */
export function readRun(key: string, cookies: string | null): Run | null {
  const jar = jarOf(cookies);
  const acts = unseal<Acts>(key, "acts", jar.get(ACTS));
  if (!acts) return null;
  const seen = unseal<SeenList>(key, "seen", jar.get(SEEN));
  return { ...acts, seen: seen?.began === acts.began ? seen.seen : [] };
}

const cookie = (name: string, value: string, secure: boolean) =>
  `${name}=${value}; Path=/practice; Max-Age=86400; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

export function actsCookie(key: string, run: Run, secure: boolean): string {
  const { seen: _seen, ...acts } = run;
  return cookie(ACTS, seal(key, "acts", acts), secure);
}

/** Null when the list is full, which leaves the last good one in place. */
export function seenCookie(key: string, run: Run, secure: boolean): string | null {
  const sealed = seal(key, "seen", { began: run.began, seen: run.seen } satisfies SeenList);
  return sealed.length > ROOM ? null : cookie(SEEN, sealed, secure);
}

/**
 * What the shopper wrote to the sender, so that the note page can show it back to them. It stays in
 * their own browser for the day. It is no part of the run, so no receipt can carry it.
 */
export function readWords(key: string, cookies: string | null, run: Run): readonly string[] {
  const kept = unseal<WordList>(key, "words", jarOf(cookies).get(WORDS));
  return kept?.began === run.began ? kept.words : [];
}

export function wordsCookie(key: string, run: Run, words: readonly string[], secure: boolean) {
  const kept = [...words];
  const sealed = () => seal(key, "words", { began: run.began, words: kept } satisfies WordList);
  // The oldest are let go of first when there is no more room.
  for (let i = 0; sealed().length > ROOM; i++) kept[i] = "";
  return cookie(WORDS, sealed(), secure);
}

/** The whole run in one line, for its receipt. */
export const runToken = (key: string, run: Run) => seal(key, "run", run);
export const openToken = (key: string, token: string | undefined) => unseal<Run>(key, "run", token);

/** The run an address stands for: one sealed in the address, or the one we keep as an example. */
export const openRun = (key: string, name: string | undefined) =>
  name === "example" ? EXAMPLE : openToken(key, name);

/** Kept apart from everything else its parent signs, so neither use can stand in for the other. */
const OWN_USE = "legibility practice street, runs and receipts, v1";

/**
 * The key every run is signed with, or null while the street is shut. It opened on 27 December
 * 2026 with Krish's yes, and LEGIBILITY_PRACTICE=off shuts every page of it. The street signs with
 * its own key when it is given one, and otherwise with one made from EXPORT_ID_KEY, which cannot be
 * worked back to it. With neither, it stays shut.
 */
export function practiceKey(): string | null {
  if (!isOn("practice")) return null;
  const own = process.env.LEGIBILITY_PRACTICE_KEY ?? "";
  if (own.length >= 32) return own;
  const parent = process.env.EXPORT_ID_KEY ?? "";
  return parent.length >= 32
    ? createHmac("sha256", parent).update(OWN_USE).digest("base64url")
    : null;
}
