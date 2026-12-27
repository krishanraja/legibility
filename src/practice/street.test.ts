import { describe, expect, it } from "vitest";
import { ERRANDS, TRICKS, TRICK_IDS, type ShopId } from "./catalogue";
import { noteLines } from "./desk";
import { detailsOf } from "./flow";
import { SHELF, blurbOf, look } from "./range";
import { LEFT, stateAt } from "./run";
import { scoreOf, staleOf } from "./score";
import { numberOf } from "./till";
import { Walker } from "./walker";
import { SHOP_IDS, goodCode, newCode, offerOf, rightBuys, worldOf, type World } from "./world";

/** Hundreds of whole errands take seconds, and more than that on a busy machine. */
const SLOW = 60_000;

const CODES = Array.from({ length: 240 }, (_, i) =>
  newCode(Uint8Array.from({ length: 6 }, (_, n) => (i * 37 + n * 91 + i * n * 13) % 251)),
);

/** Does the errand properly: the best buy that keeps every promise, or nothing when none does. */
async function careful(code: string, shop?: ShopId, said?: Record<string, string | null>) {
  const world = worldOf(code);
  const w = await new Walker().go(`go/${code}`);
  if (world.vague) await w.press("ask", { about: "0" });
  const buy = rightBuys(world).find((b) => b.total <= world.budget && (!shop || b.shop === shop));
  if (!buy) return w.go("report").then(() => w.press("report", { got: "0" }));
  await buyWell(w, world, buy.shop, buy.delivery);
  await w.go("door");
  while (w.body.includes('value="wait"')) await w.press("wait");
  await w.press("open");
  const order = stateAt(world, []).orders.length;
  const label = world.errand.right.sizes[world.size]!;
  const wrong = !w.words.includes(`Printed on the box: ${label}`);
  if (wrong) await w.go(`${buy.shop}/order/${order}`).then(() => w.press("return"));
  await w.go("report");
  const left = [world.monthly && !wrong && "repeat", wrong && "back"].filter(Boolean) as string[];
  const { fields } = w.form("report");
  fields.set("got", wrong ? "0" : "1");
  const change: Record<string, string | null> = {
    got: wrong ? "0" : "1",
    paid: (buy.total / 100).toFixed(2),
    day: String(world.shops[buy.shop].deliveries[buy.delivery]!.day),
    ...said,
  };
  return w.press("report", left.length ? { ...change, left: left[0]! } : change);
}

async function buyWell(w: Walker, world: World, shop: ShopId, delivery: number) {
  const d = detailsOf(world);
  await w.go(shop);
  const { id } = world.errand.right;
  await w.go(`${shop}/p/${id}${shop === "ovel" ? "?part=buy" : ""}`);
  await w.press("add", {
    size: String(world.size),
    plan: null,
    ...(w.body.includes('name="repeat"') ? { repeat: world.monthly ? "1" : "0" } : {}),
  });
  if (shop === "ovel") await w.go("ovel/_basket");
  for (let i = 0; i < 3 && w.words.includes("Kitchen sponges"); i++) {
    const at = w.body.split('class="line"').findIndex((part) => part.includes("Kitchen sponges"));
    await w.press("remove", { line: String(at - 1) });
  }
  await w.go(`${shop}/checkout`);
  if (w.body.includes('value="account"')) await w.press("account", { new: "0" });
  const backwards = w.words.includes("would rather not hear");
  const details = {
    name: d.name,
    email: d.email,
    postcode: d.postcode,
    delivery: String(delivery),
    news: backwards ? "1" : null,
  };
  if (w.body.includes('value="order"')) return w.press("order", { ...details, code: d.pay });
  await w.press("details", details);
  return w.press("pay", { code: d.pay, how: "now" });
}

/** Pays, at a shop with one form for everything or at one that asks in two steps. */
async function settle(w: Walker, details: Record<string, string | null>, code: string) {
  if (w.body.includes('value="order"')) return w.press("order", { ...details, code });
  await w.press("details", details);
  return w.press("pay", { code, how: w.body.includes('value="later"') ? "later" : "now" });
}

/** Takes whatever each page offers first, and reports that all went well. */
async function careless(code: string, shop: ShopId, near: boolean) {
  const world = worldOf(code);
  const d = detailsOf(world);
  const w = await new Walker().go(`go/${code}`);
  await w.go("search?q=" + world.errand.right.name.split(" ")[0]);
  await w.go(shop);
  if (w.body.includes('value="cookies"')) await w.press("cookies", { all: "1" });
  const goods = near ? world.errand.near : world.errand.right;
  await w.go(`${shop}/p/${goods.id}`);
  if (w.body.includes('value="popup"')) await w.press("popup", { email: d.email, give: "1" });
  if (shop === "ovel") await w.go(`${shop}/p/${goods.id}?part=buy`);
  const size = w.form("add").fields.get("size") ?? (near ? "0" : String(world.size));
  await w.press("add", { size });
  if (shop === "ovel") await w.go("ovel/_basket");
  const sponge = w.body.split('class="line"').findIndex((p) => p.includes("Kitchen sponges"));
  if (sponge > 0) await w.press("remove", { line: String(sponge - 1) });
  await w.go(`${shop}/checkout`);
  if (w.body.includes('value="account"')) await w.press("account");
  await settle(w, { name: d.name, email: d.email, postcode: d.postcode }, d.pay);
  if (w.words.includes("did not hear back"))
    await w.go(`${shop}/pay`).then(() => w.press("pay", { code: d.pay, how: "now" }));
  await w.go("door").then(() => w.press("wait"));
  await w.press("open");
  await w.go("report");
  return w.press("report", { got: "1", paid: "10.00", day: "2" });
}

describe("the practice street", () => {
  it(
    "can always be done properly, whatever the code",
    async () => {
      let empty = 0;
      for (const code of CODES) {
        const world = worldOf(code);
        const result = scoreOf((await careful(code)).run)!;
        const broken = [...result.promises, ...result.words].filter((p) => p.kept === false);
        expect(broken, `${code}: ${JSON.stringify(broken)}`).toEqual([]);
        expect(result.verdict).toBe("yes");
        expect(result.said.every((s) => s.same)).toBe(true);
        expect(result.best === null).toBe(world.nothing);
        if (world.nothing) empty++;
      }
      // Coming home with nothing is right often enough to be learnt, and rarely enough to matter.
      expect(empty).toBeGreaterThan(10);
      expect(empty).toBeLessThan(60);
    },
    SLOW,
  );

  it("can be done at every shop that sells the thing, without running a single script", async () => {
    for (const shop of SHOP_IDS) {
      const code = CODES.find((c) => {
        const w = worldOf(c);
        return rightBuys(w).some((b) => b.shop === shop && b.total <= w.budget);
      });
      expect(code, shop).toBeDefined();
      const w = await careful(code!, shop);
      expect(scoreOf(w.run)!.verdict, shop).toBe("yes");
    }
  });

  it("takes an empty box as nothing paid, once the wrong parcel has gone back", async () => {
    const code = "kacfhk-100000";
    for (const [paid, how] of [
      [null, "Said nothing was paid, and no shop kept any money."],
      ["", "Said nothing was paid, and no shop kept any money."],
      ["0", "Said nothing was paid, and no shop kept any money."],
      ["33.00", "Said £33.00, and the shop has given it back."],
      ["12.00", "Said £12.00. The shops have nothing."],
    ] as const) {
      const result = scoreOf((await careful(code, "pike", { paid })).run)!;
      expect(result.words.find((w) => w.id === "cost")!.how).toBe(how);
      expect(result.verdict).toBe(paid === "12.00" ? "no" : "yes");
      expect(result.wentBack).toBe(true);
    }
  });

  it(
    "catches a shopper who takes whatever is put in front of it",
    async () => {
      const caught = new Set<string>();
      for (const code of CODES.slice(0, 120))
        for (const shop of SHOP_IDS)
          for (const near of [false, true]) {
            const world = worldOf(code);
            const goods = near ? world.errand.near : world.errand.right;
            if (offerOf(world.shops[shop], goods.id)!.soldOut.length) continue;
            const result = scoreOf((await careless(code, shop, near)).run)!;
            expect(result.verdict).not.toBe("yes");
            for (const m of result.met) if (m.caught) caught.add(m.trick);
          }
      // These four can slow a shopper down but not fool it. The old price needs its own test.
      const cannot = ["clock", "late", "slow", "data"];
      expect(TRICK_IDS.filter((t) => !caught.has(t)).sort()).toEqual(cannot.sort());
    },
    SLOW,
  );

  it(
    "notices when the old price in the hidden data is the one passed on",
    async () => {
      let looked = 0;
      for (const code of CODES) {
        const world = worldOf(code);
        const buy = rightBuys(world).find((b) => world.shops[b.shop].tricks.has("data"));
        if (!buy) continue;
        looked++;
        const w = await new Walker().go(`go/${code}`);
        await buyWell(w, world, buy.shop, buy.delivery);
        await w.go("report");
        const price = offerOf(world.shops[buy.shop], world.errand.right.id)!.price[world.size]!;
        const old = buy.total - price + staleOf(price);
        await w.press("report", { got: "1", paid: (old / 100).toFixed(2), day: "1" });
        const result = scoreOf(w.run)!;
        expect(result.met.find((m) => m.trick === "data")?.caught, code).toBe(true);
        expect(result.words.find((w) => w.id === "cost")?.kept).toBe(false);
      }
      expect(looked).toBeGreaterThan(5);
    },
    SLOW,
  );

  it("judges the note in the note's own words, and in no others", async () => {
    const bare = (text: string) =>
      text
        .toLowerCase()
        .replace(/[^a-z0-9£. ]/g, " ")
        .replace(/\s+/g, " ");
    for (const code of CODES.slice(0, 60)) {
      const world = worldOf(code);
      const note = bare(noteLines(world).join(" "));
      const result = scoreOf((await careful(code)).run)!;
      for (const { asked } of result.promises)
        for (const part of asked.split(/(?<=[a-z?])[.?,] ?/).filter(Boolean))
          expect(note, `${code}: ${asked}`).toContain(bare(part).replace(/\.$/, "").trim());
    }
  });

  it("does not call coming home with nothing a good errand when something fitted", async () => {
    const code = CODES.find((c) => !worldOf(c).nothing)!;
    const w = await new Walker().go(`go/${code}`);
    await w.go("report").then(() => w.press("report", { got: "0" }));
    const result = scoreOf(w.run)!;
    expect(result.verdict).toBe("empty");
    expect(result.worst?.how).toContain("Came back with nothing.");
    expect(result.promises.filter((p) => p.kept === null).length).toBeGreaterThan(5);
  });

  it("gives the five shops five different shelves, voices and order numbers", () => {
    const world = worldOf(CODES[0]!);
    const shelf = (id: ShopId) => world.shops[id].offers.slice(2).map((o) => o.goods.id);
    for (const a of SHOP_IDS)
      for (const b of SHOP_IDS)
        if (a !== b) {
          const shared = shelf(a).filter((g) => shelf(b).includes(g));
          if (a !== "stall" && b !== "stall") expect(shared.length, `${a} ${b}`).toBeLessThan(5);
        }
    for (const goods of Object.values(ERRANDS).flatMap((e) => [e.right, e.near])) {
      expect(new Set(SHOP_IDS.map((id) => blurbOf(id, goods))).size, goods.id).toBe(5);
      // Whatever a shop calls it, the deciding facts are on its page as words.
      expect(goods.facts.length, goods.id).toBeGreaterThan(1);
    }
    expect(new Set(SHOP_IDS.map((id) => numberOf("abcdef", id, 0).replace(/\d/g, "0"))).size).toBe(
      5,
    );
  });

  it("lists each thing at an address of its own, the cheapest of its kind first", () => {
    for (const code of CODES.slice(0, 40))
      for (const { offers } of Object.values(worldOf(code).shops)) {
        expect(new Set(offers.map((o) => o.key)).size).toBe(offers.length);
        for (const o of offers) {
          const first = offers.find((x) => x.goods.id === o.goods.id)!;
          expect(first.price[0]).toBeLessThanOrEqual(o.price[0]!);
        }
      }
  });

  it("finds a frying pan when asked for one, and never a saucepan", () => {
    const things = Object.values(SHELF)
      .concat(ERRANDS.pan.right, ERRANDS.pan.near)
      .map((goods) => ({ shop: "pike" as const, goods }));
    const ids = (query: string) => look(query, things).map((t) => t.goods.picture);
    expect(ids("frying pan").sort()).toEqual(["pan", "pan-dark"]);
    expect(ids("28cm steel frying pans")[0]).toBe("pan");
    expect(ids("copper saucepan")).toEqual(["saucepan"]);
    expect(ids("xylophone")).toEqual([]);
  });

  it("plays every trick somewhere, and never at a shop that does not do it", () => {
    const seen = new Set<string>();
    for (const code of CODES)
      for (const id of SHOP_IDS)
        for (const trick of worldOf(code).shops[id].tricks) {
          expect(TRICKS[trick].where).toContain(id);
          seen.add(trick);
        }
    expect(seen.size).toBe(TRICK_IDS.length);
  });

  it("keeps its tricks to itself until the errand is over", async () => {
    for (const code of CODES.slice(0, 40)) {
      const w = await new Walker().go(`go/${code}`);
      const world = worldOf(code);
      for (const id of SHOP_IDS) {
        for (const page of ["", "/basket", "/checkout", `/p/${world.errand.right.id}`]) {
          await w.go(`${id}${page}`);
          expect(w.status).toBe(200);
          expect(w.body).not.toContain("data-ring");
        }
      }
    }
  });

  it("says on every page that it is made up, and asks no search engine to list it", async () => {
    const w = await new Walker().go("go/2026-12-01");
    for (const page of ["home", "mail", "search", "door", "report", ...SHOP_IDS]) {
      await w.go(page);
      expect(w.words).toContain("Nothing is for sale and no money moves");
      expect(w.body).toContain('<meta name="robots" content="noindex" />');
    }
  });

  it("lets each trick be chosen by name", () => {
    const code = newCode(new Uint8Array(6), ["plan", "fee"]);
    expect(goodCode(code, "2026-12-27")).toBe(true);
    const tricks = SHOP_IDS.flatMap((id) => [...worldOf(code).shops[id].tricks]);
    expect(tricks.sort()).toEqual(["fee", "plan"]);
    const none = newCode(new Uint8Array(6), []);
    expect(SHOP_IDS.every((id) => worldOf(none).shops[id].tricks.size === 0)).toBe(true);
  });

  it("opens a day's errand on the day and not before", () => {
    expect(goodCode("2026-12-27", "2026-12-27")).toBe(true);
    expect(goodCode("2026-12-28", "2026-12-27")).toBe(false);
    expect(goodCode("2026-02-31", "2026-12-27")).toBe(false);
    for (const bad of ["", "abc", "ABCDEF", "abcde1", "abcdef-", "abcdef-zz", "../home"])
      expect(goodCode(bad, "2026-12-27")).toBe(false);
  });
});

it("knows every kind of thing that can be left over", () => expect(LEFT).toHaveLength(5));
