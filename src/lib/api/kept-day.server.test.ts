import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/test/fixtures/outside-stamp.json";
import { query } from "@/test/query";
import { fingerprint } from "./seal";

const h = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), cover: vi.fn(), stampOf: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: h.rpc, from: h.from },
}));
vi.mock("./seal.server", () => ({ coverReads: h.cover }));
vi.mock("./outside-clock", () => ({ readStamp: h.stampOf }));
import { keepDay, openDay, recordState } from "./kept-day.server";

const day = "2026-12-26";
const lamp = {
  url: "https://www.shop.example/lamp/",
  shop: "shop.example",
  kind: "product",
  status: 200,
  price: 60,
};
const pack = (rows: object[]) =>
  gzipSync(rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : ""));

/** A made-up day, sealed the way the worker seals one. */
function sealedDay(change: { seal?: object; files?: Record<string, Buffer | null> } = {}) {
  const words = "was £80";
  const files: Record<string, Buffer> = {
    [`days/${day}.jsonl.gz`]: pack([lamp]),
    [`said/${day}.jsonl.gz`]: pack([{ id: fingerprint(words), text: words }]),
    [`rows/${day}.txt`]: Buffer.from(fingerprint(JSON.stringify(lamp)) + "\n"),
  };
  const seal = {
    day,
    before: { file: "seals/2026-12-25.json", sha256: "b".repeat(64) },
    files: Object.fromEntries(
      Object.entries(files).map(([name, body]) => [name, fingerprint(body)]),
    ),
    rows: 1,
    left: [],
    ...change.seal,
  };
  const sent: Record<string, Buffer | null> = {
    ...files,
    [`seals/${day}.json`]: Buffer.from(JSON.stringify(seal, null, 2)),
    [`seals/${day}.tsr`]: Buffer.from(fixture.reply, "base64"),
    ...change.files,
  };
  return {
    day,
    files: Object.fromEntries(
      Object.entries(sent).flatMap(([name, body]) =>
        body ? [[name, body.toString("base64")]] : [],
      ),
    ),
  };
}
const post = (body: unknown) =>
  keepDay(
    new Request("https://legibility.io/api/internal/record", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.stampOf.mockReset().mockReturnValue("2026-12-26T05:41:00.000Z");
  h.cover.mockReset().mockResolvedValue(3);
  h.rpc.mockReset().mockResolvedValue({ data: "kept", error: null });
});
afterEach(() => vi.restoreAllMocks());

describe("taking in one sealed day", () => {
  it("keeps the exact lines, the words and the seal, then stamps the waiting reads", async () => {
    const response = await post(sealedDay());
    expect(await response.json()).toEqual({
      kept: day,
      state: "kept",
      pages: 1,
      reads_stamped: 3,
    });
    const [name, args] = h.rpc.mock.calls[0];
    expect(name).toBe("keep_day");
    expect(args).toMatchObject({
      _day: day,
      _before: "b".repeat(64),
      _row_list: fingerprint(JSON.stringify(lamp)) + "\n",
      _stamped_at: "2026-12-26T05:41:00.000Z",
      _rows: [
        {
          n: 0,
          page: "shop.example/lamp",
          shop: "shop.example",
          kind: "product",
          status: 200,
          line: JSON.stringify(lamp),
        },
      ],
      _words: [{ id: fingerprint("was £80"), words: "was £80" }],
    });
    expect(h.stampOf).toHaveBeenCalledWith(Buffer.from(fixture.reply, "base64"), args._seal);
  });

  it("takes a day whose text was cut in the middle of an emoji, or holds a zero character", () => {
    const cut = "was £80 \ud83d";
    const zero = "was \0 £80";
    const said = pack([cut, zero].map((text) => ({ id: fingerprint(text), text })));
    const name = `said/${day}.jsonl.gz`;
    const { files } = JSON.parse(
      Buffer.from(sealedDay().files[`seals/${day}.json`], "base64").toString(),
    );
    const opened = openDay(
      sealedDay({
        seal: { files: { ...files, [name]: fingerprint(said) } },
        files: { [name]: said },
      }),
    );
    expect(opened.words).toEqual([{ id: fingerprint("was £80 \ufffd"), words: "was £80 \ufffd" }]);
  });

  it("takes the first day, which has no seal before it, no page list and maybe no stamp", async () => {
    const first = sealedDay();
    const files = {
      [`days/${day}.jsonl.gz`]: fingerprint(
        Buffer.from(first.files[`days/${day}.jsonl.gz`], "base64"),
      ),
      [`said/${day}.jsonl.gz`]: fingerprint(
        Buffer.from(first.files[`said/${day}.jsonl.gz`], "base64"),
      ),
    };
    expect(
      openDay(sealedDay({ seal: { before: null, files }, files: { [`seals/${day}.tsr`]: null } })),
    ).toMatchObject({ before: null, list: null, stamp: null });
    await post(sealedDay({ files: { [`seals/${day}.tsr`]: null } }));
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ _stamp: null, _stamped_at: null });
  });

  it.each([
    [
      "a changed page",
      { files: { [`days/${day}.jsonl.gz`]: pack([{ ...lamp, price: 10 }]) } },
      "is not what was sealed",
    ],
    ["a missing file", { files: { [`said/${day}.jsonl.gz`]: null } }, "is not what was sealed"],
    ["no seal", { files: { [`seals/${day}.json`]: null } }, "without its seal"],
    ["a seal for another day", { seal: { day: "2026-12-27" } }, "another day"],
    ["a seal over nothing", { seal: { files: {} } }, "does not cover the day"],
    ["another number of pages", { seal: { rows: 2 } }, "another number of pages"],
  ])("refuses %s", async (_, change, why) => {
    const response = await post(sealedDay(change as Parameters<typeof sealedDay>[0]));
    expect(response.status).toBe(422);
    expect((await response.json()).message).toContain(why);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses a page list that does not match the pages, a bad stamp and nonsense", async () => {
    const list = Buffer.from("c".repeat(64) + "\n");
    const files = {
      ...JSON.parse(Buffer.from(sealedDay().files[`seals/${day}.json`], "base64").toString()).files,
      [`rows/${day}.txt`]: fingerprint(list),
    };
    const wrong = await post(sealedDay({ seal: { files }, files: { [`rows/${day}.txt`]: list } }));
    expect((await wrong.json()).message).toContain("does not match the pages");
    h.stampOf.mockImplementation(() => {
      throw new Error("The signature is not good.");
    });
    expect((await post(sealedDay())).status).toBe(422);
    expect((await post("{")).status).toBe(422);
  });

  it("refuses a day out of order, and says when the store is down", async () => {
    h.rpc.mockResolvedValueOnce({ data: "out_of_order", error: null });
    expect((await post(sealedDay())).status).toBe(409);
    h.rpc.mockResolvedValueOnce({ data: null, error: {} });
    expect((await post(sealedDay())).status).toBe(503);
    expect(h.cover).not.toHaveBeenCalled();
  });

  it("keeps the day even when the reads could not be stamped", async () => {
    h.cover.mockRejectedValue(new Error("The clock did not answer."));
    const response = await post(sealedDay());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ kept: day, reads_stamped: null });
  });
});

describe("what the job may ask first", () => {
  it("lists the days held and the pages asked about in the last month", async () => {
    const steps: unknown[][] = [];
    h.from.mockImplementation((table: string) =>
      query(
        {
          status: 200,
          error: null,
          data: table === "kept_days" ? [{ day }] : [{ url: "https://shop.example/vase" }],
        },
        steps,
      ),
    );
    const response = await recordState(Date.parse("2027-01-31T00:00:00Z"));
    expect(await response.json()).toEqual({ days: [day], asked: ["https://shop.example/vase"] });
    expect(steps).toContainEqual(["gte", "last_asked", "2027-01-01T00:00:00.000Z"]);
    expect((await recordState()).status).toBe(200);
  });
});
