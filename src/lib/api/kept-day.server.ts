// Taking in one sealed day of the daily record. Every fingerprint is worked out again here, so a
// day that was changed on its way is refused, and the database refuses a day out of its order.
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { boundedText } from "./bounded-json";
import { readStamp } from "./outside-clock";
import { pageKey } from "./page-key";
import { fingerprint } from "./seal";
import { coverReads } from "./seal.server";
import { confirmedLookup } from "./unavailable";

/** Vercel stops a request near 4.5 MB. A day of 1,300 pages is about half a megabyte. */
const MOST_SENT = 4_400_000;
const MOST_UNPACKED = 64 * 1024 * 1024;

const sent = z.strictObject({ day: z.iso.date(), files: z.record(z.string(), z.base64()) });
const seal = z.object({
  day: z.string(),
  before: z.object({ sha256: z.string() }).nullable(),
  files: z.record(z.string(), z.string()),
  rows: z.int(),
});
const row = z.object({
  url: z.url(),
  shop: z.string(),
  kind: z.enum(["product", "terms", "returns", "delivery"]),
  status: z.int().nullish(),
  claims: z.string().nullish(),
  said: z.string().nullish(),
});
const word = z.object({ id: z.string(), text: z.string() });

class DayError extends Error {}
function must(ok: unknown, why: string): asserts ok {
  if (!ok) throw new DayError(why);
}
const lines = (packed: Buffer) =>
  gunzipSync(packed, { maxOutputLength: MOST_UNPACKED })
    .toString("utf8")
    .split("\n")
    .filter(Boolean);

/** Opens a sent day and proves it is the day that was sealed. */
export function openDay(raw: unknown) {
  const { day, files } = sent.parse(raw);
  const file = (name: string) => (files[name] ? Buffer.from(files[name], "base64") : null);
  const sealBytes = file(`seals/${day}.json`);
  must(sealBytes, "The day came without its seal.");
  const sealText = sealBytes.toString("utf8");
  const said = seal.parse(JSON.parse(sealText));
  must(said.day === day, "The seal is for another day.");
  for (const [name, sum] of Object.entries(said.files)) {
    const body = file(name);
    must(body && fingerprint(body) === sum, `${name} is not what was sealed.`);
  }
  const dayFile = `days/${day}.jsonl.gz`;
  const saidFile = `said/${day}.jsonl.gz`;
  must(said.files[dayFile] && said.files[saidFile], "The seal does not cover the day.");
  const kept = lines(file(dayFile)!);
  must(kept.length === said.rows, "The day has another number of pages than its seal says.");
  const listName = `rows/${day}.txt`;
  const list = said.files[listName] ? file(listName)!.toString("utf8") : null;
  must(
    list === null || list === kept.map((line) => fingerprint(line) + "\n").join(""),
    "The list of page fingerprints does not match the pages.",
  );
  const reply = file(`seals/${day}.tsr`);
  return {
    day,
    seal: sealText,
    before: said.before?.sha256 ?? null,
    list,
    stamp: reply ? { reply: reply.toString("base64"), at: readStamp(reply, sealText) } : null,
    rows: kept.map((line, n) => {
      const { url, ...said } = row.parse(JSON.parse(line));
      return { n, page: pageKey(url), ...said, line };
    }),
    words: lines(file(saidFile)!).flatMap((line) => {
      const { id, text } = word.parse(JSON.parse(line));
      // Text cut in the middle of an emoji is written the way it was fingerprinted. The database
      // cannot hold a zero character, and one odd page must not stop the whole day.
      return text.includes("\0") ? [] : [{ id, words: Buffer.from(text).toString() }];
    }),
  };
}

const heldDays = z.array(z.object({ day: z.string() }));
const askedPages = z.array(z.object({ url: z.string() }));
const said = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** GET: the last days held, and the pages people asked about in the last month. */
export async function recordState(now = Date.now()): Promise<Response> {
  const [held, asked] = await Promise.all([
    confirmedLookup(
      "kept days",
      () =>
        supabaseAdmin.from("kept_days").select("day").order("day", { ascending: false }).limit(900),
      heldDays,
    ),
    confirmedLookup(
      "asked pages",
      () =>
        supabaseAdmin
          .from("asked_pages")
          .select("url")
          .gte("last_asked", new Date(now - 30 * 86_400_000).toISOString())
          .order("times", { ascending: false })
          .order("page")
          .limit(500),
      askedPages,
    ),
  ]);
  return said({ days: held.map((d) => d.day), asked: asked.map((a) => a.url) }, 200);
}

/** POST: one sealed day, kept whole or not at all. Then the waiting read seals get their stamp. */
export async function keepDay(request: Request): Promise<Response> {
  let opened: ReturnType<typeof openDay>;
  try {
    opened = openDay(JSON.parse(await boundedText(request, MOST_SENT)));
  } catch (error) {
    const message = error instanceof DayError ? error.message : "The day could not be read.";
    return said({ error: "not_the_sealed_day", message }, 422);
  }
  const { data, error } = await supabaseAdmin.rpc("keep_day", {
    _day: opened.day,
    _seal: opened.seal,
    _before: opened.before,
    _row_list: opened.list,
    _stamp: opened.stamp?.reply ?? null,
    _stamped_at: opened.stamp?.at ?? null,
    _rows: opened.rows,
    _words: opened.words,
  });
  if (error) return said({ error: "not_kept", message: "The day could not be kept." }, 503);
  if (data === "out_of_order")
    return said({ error: data, message: "This day does not follow the last one held." }, 409);
  let covered: number | null = null;
  try {
    covered = await coverReads();
  } catch (error) {
    console.error("[seal] read list", (error as Error).message);
  }
  return said(
    { kept: opened.day, state: data, pages: opened.rows.length, reads_stamped: covered },
    200,
  );
}
