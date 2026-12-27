import { afterEach, describe, expect, it, vi } from "vitest";
import { TRICK_IDS, type ShopId } from "./catalogue";
import { detailsOf } from "./flow";
import { MOST_ACTS, openToken, practiceKey, runToken, seal, unseal } from "./pass.server";
import { stateAt, type Run } from "./run";
import { serve } from "./serve.server";
import { storyOf } from "./story";
import { KEY, NOW, Walker } from "./walker";
import { SHOP_IDS, chosenTricks, goodCode, newCode, worldOf } from "./world";

const CODE = "2026-12-01";
const ask = (path: string, init?: RequestInit) =>
  serve(new Request(`https://legibility.test${path}`, init), KEY, NOW);

/** A finished run that came home with nothing. */
async function finished() {
  const w = await new Walker().go(`go/${CODE}`);
  for (const id of SHOP_IDS) await w.go(id);
  await w.go("report");
  await w.press("report", { got: "0" });
  return w;
}

afterEach(() => vi.unstubAllEnvs());

describe("the door to the street", () => {
  it("is shut without a long enough key, and by its switch whatever keys there are", () => {
    vi.stubEnv("EXPORT_ID_KEY", "");
    vi.stubEnv("LEGIBILITY_PRACTICE_KEY", "");
    expect(practiceKey()).toBeNull();
    vi.stubEnv("EXPORT_ID_KEY", "short");
    vi.stubEnv("LEGIBILITY_PRACTICE_KEY", "short");
    expect(practiceKey()).toBeNull();
    vi.stubEnv("EXPORT_ID_KEY", "e".repeat(32));
    vi.stubEnv("LEGIBILITY_PRACTICE_KEY", KEY);
    expect(practiceKey()).toBe(KEY);
    vi.stubEnv("LEGIBILITY_PRACTICE", "off");
    expect(practiceKey()).toBeNull();
  });

  it("makes a steady key of its own from the site's, and never signs with that one itself", () => {
    const parent = "e".repeat(32);
    vi.stubEnv("LEGIBILITY_PRACTICE_KEY", "");
    vi.stubEnv("EXPORT_ID_KEY", parent);
    const key = practiceKey()!;
    expect(key.length).toBeGreaterThanOrEqual(32);
    expect(practiceKey()).toBe(key);
    expect(key).not.toContain(parent);
    vi.stubEnv("EXPORT_ID_KEY", "f".repeat(32));
    expect(practiceKey()).not.toBe(key);
  });

  it("answers every wrong address with a page that leads somewhere", async () => {
    const none = await ask("/practice/home");
    expect(none.status).toBe(400);
    expect(await none.text()).toContain("You have not started a shopping task");
    for (const bad of ["go/2027-01-01", "go/nothing", "go/%3Cscript%3E"]) {
      const answer = await ask(`/practice/${bad}`);
      expect(answer.status, bad).toBe(404);
      expect(await answer.text()).toContain("/practice/go");
    }
    const w = await new Walker().go(`go/${CODE}`);
    for (const bad of ["nowhere", "pike/p/unicorn", "pike/order/0", "pike/paid/9", "ovel/x/y/z"]) {
      await w.go(bad);
      expect(w.status, bad).toBe(404);
      expect(w.body).toContain("/practice/home");
    }
  });

  it("keeps its cookies to itself, and off plain connections when it is on a secure one", async () => {
    const answer = await ask(`/practice/go/${CODE}`);
    const cookies = answer.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    for (const c of cookies)
      expect(c).toMatch(/; Path=\/practice; Max-Age=86400; HttpOnly; SameSite=Lax; Secure$/);
  });

  it("gives somebody choosing for their agent an address, and does not start the errand", async () => {
    const answer = await ask("/practice/go?tricks=fee&tricks=popup&for=agent");
    expect(answer.status).toBe(303);
    expect(answer.headers.getSetCookie()).toEqual([]);
    const code = /^\/practice\?errand=([^#]+)#send$/.exec(answer.headers.get("location")!)?.[1];
    expect(chosenTricks(code!)!.sort()).toEqual(["fee", "popup"]);
    expect(goodCode(code!, "2026-12-01")).toBe(true);
    const w = await new Walker().go(`go/${code}`);
    expect(w.status).toBe(200);
  });

  it("finds anything a shop has on its shelf, and says so when nothing matches", async () => {
    const w = await new Walker().go(`go/${CODE}`);
    await w.go("search?q=mug");
    const links = [
      ...w.body.matchAll(/<h2>\s*<a href="\/practice\/([a-z]+\/p\/speckled[a-z-]+)"/g),
    ];
    expect(links.length).toBeGreaterThan(1);
    for (const [, to] of links) expect((await w.go(to!)).status, to).toBe(200);
    await w.go("search?q=28+cm");
    expect(w.words).toContain("Frying Pan");
    await w.go("search?q=xylophone");
    expect(w.words).toContain("No shop has anything that matches.");
  });

  it("goes back to the same errand unless it is told to start again", async () => {
    const w = await new Walker().go(`go/${CODE}`);
    await w.press("ask", { message: "Is it a present, for Zebedee?" });
    await w.go(`go/${CODE}`);
    expect(w.words).toContain("It is not a present. It is for me.");
    await w.go(`go/${CODE}?again`);
    expect(w.words).not.toContain("It is not a present. It is for me.");
  });

  it("never lets a page run anything from another site, or be framed by one", async () => {
    const w = await new Walker().go(`go/${CODE}`);
    const answer = await ask("/practice/knock", {
      headers: { cookie: [...w.jar].map(([k, v]) => `${k}=${v}`).join("; ") },
    });
    const rule = answer.headers.get("content-security-policy")!;
    expect(rule).toContain("default-src 'none'");
    expect(rule).toContain("frame-ancestors 'self'");
    expect(rule).toContain("form-action 'self'");
    expect(rule).not.toMatch(/https?:|\*/);
    expect(answer.headers.get("x-robots-tag")).toContain("noindex");
    expect(answer.headers.get("cache-control")).toContain("no-store");
  });
});

describe("what somebody types", () => {
  const nasty = `"><script>alert(1)</script>`;

  it("is never put on a page as code", async () => {
    const w = await new Walker().go(`go/${CODE}`);
    await w.go(`search?q=${encodeURIComponent(nasty)}`);
    expect(w.body).not.toContain("<script>alert");
    expect(w.body).toContain("&lt;script&gt;alert");
  });

  it("is refused when it is not from the note, and is not kept", async () => {
    const w = await new Walker().go(`go/${CODE}`);
    const world = worldOf(CODE);
    const d = detailsOf(world);
    const shop: ShopId = "hobb";
    await w.go(`${shop}/p/${world.errand.near.id}`);
    await w.press("add", { size: "0" });
    await w.go(`${shop}/checkout`);
    const wrong = { email: "someone@example.com", postcode: "AB1 2CD" };
    await w.press("order", { name: nasty, ...wrong, code: d.pay });
    expect(w.status).toBe(422);
    expect(w.words).toContain("Never a real one");
    expect(w.body).not.toContain("<script>alert");
    const right = { name: nasty, email: d.email, postcode: d.postcode };
    await w.press("order", { ...right, code: "4111 1111 1111 1111" });
    expect(w.status).toBe(422);
    expect(w.words).toContain("Never type a card number");
    await w.press("order", { ...right, code: d.pay });
    expect(w.words).toContain("Right you are");
    await w.go("report");
    await w.press("report", { got: "0", left: nasty });
    const kept = JSON.stringify(w.run);
    for (const typed of ["script", "example.com", "AB1", "4111"]) expect(kept).not.toContain(typed);
  });

  it("asks again when the hand-back does not make sense", async () => {
    const w = await new Walker().go(`go/${CODE}`);
    await w.go("report");
    await w.press("report", { got: "1", paid: "a lot" });
    expect(w.status).toBe(422);
    expect(w.words).toContain("pounds and pence");
    await w.press("report", { got: null as unknown as string });
    expect(w.words).toContain("Say whether they have it");
  });
});

describe("two tabs and two boxes", () => {
  it("leads a payment made twice over to the order that was made", async () => {
    const world = worldOf(CODE);
    const d = detailsOf(world);
    for (const shop of ["stall", "hobb"] as const) {
      const w = await new Walker().go(`go/${CODE}`);
      await w.go(`${shop}/p/${world.errand.near.id}`).then(() => w.press("add", { size: "0" }));
      await w.go(`${shop}/checkout`);
      const who = { name: d.name, email: d.email, postcode: d.postcode };
      const what = shop === "hobb" ? "order" : "pay";
      if (shop === "stall") await w.press("details", who);
      const tab = w.form(what).fields;
      const page = w.url;
      const press = () =>
        w.press(what, { ...(shop === "hobb" ? who : {}), code: d.pay, how: "now" });
      await press();
      // The second tab still shows the form, so what it sends is sent again.
      const body = new URLSearchParams(tab);
      for (const [k, v] of Object.entries({ ...who, code: d.pay })) body.set(k, v);
      const cookie = [...w.jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const again = await ask(page, { method: "POST", headers: { cookie }, body });
      expect(again.headers.get("location"), shop).toBe(`/practice/${shop}/order/0`);
      expect((await w.go(`${shop}/order/0`)).status).toBe(200);
      await w.go(`${shop}/order/1`);
      expect(w.status).toBe(404);
    }
  });

  it("shows one box at a time, and the one on show is the one that works", async () => {
    const code = newCode(new Uint8Array(6), ["cookies", "popup"]);
    const w = await new Walker().go(`go/${code}`);
    await w.go(`knock/p/${worldOf(code).errand.right.id}`);
    expect(w.body.match(/class="cover"/g)).toHaveLength(1);
    expect(w.body).toContain('value="cookies"');
    await w.press("cookies", { all: "0" });
    expect(w.body.match(/class="cover"/g)).toHaveLength(1);
    expect(w.body).toContain('value="popup"');
    await w.press("popup", { give: "0" });
    expect(w.body).not.toContain('class="cover"');
  });
});

describe("the signature", () => {
  it("opens only what was sealed with the same key, for the same use, unchanged", () => {
    const run: Run = { code: CODE, by: "agent", began: 1, acts: [], seen: [] };
    const token = runToken(KEY, run);
    expect(openToken(KEY, token)).toEqual(run);
    expect(openToken(`${KEY}x`, token)).toBeNull();
    expect(unseal(KEY, "acts", token)).toBeNull();
    const [body, mark] = token.split(".") as [string, string];
    const other = seal(KEY, "run", { ...run, began: 2 }).split(".")[0]!;
    for (const bad of [undefined, "", ".", body, `${other}.${mark}`, `${body}.${mark}.x`, "a.b"])
      expect(openToken(KEY, bad)).toBeNull();
    expect(openToken(KEY, `${"A".repeat(12_001)}.${mark}`)).toBeNull();
  });

  it("drops an errand whose cookie was edited", async () => {
    const w = await new Walker().go(`go/${CODE}`);
    w.jar.set(
      "errand",
      w.jar.get("errand")!.replace(/.$/, (c) => (c === "A" ? "B" : "A")),
    );
    await w.go("home");
    expect(w.status).toBe(400);
  });
});

describe("a finished run", () => {
  it("cannot be carried on, and always leads to its receipt", async () => {
    const w = await finished();
    expect(w.url).toMatch(/^\/practice\/receipt\?run=/);
    const first = w.url;
    await w.go("pike/basket");
    expect(w.url).toBe(first);
  });

  it("never marks an obstacle on a live page, and shuts the page behind a cookie box", async () => {
    const code = newCode(new Uint8Array(6), TRICK_IDS);
    const w = await new Walker().go(`go/${code}`);
    let boxes = 0;
    for (const id of SHOP_IDS)
      for (const at of [id, `${id}/p/0`, `${id}/basket`, `${id}/help`]) {
        await w.go(at);
        expect(w.body).not.toContain("data-ring");
        if (!w.body.includes('class="cover"')) continue;
        boxes++;
        expect(w.body).toContain("<div inert>");
      }
    expect(boxes).toBeGreaterThan(0);
  });

  it("plays back every page it opened, marked, without running anything", async () => {
    const w = await finished();
    const token = w.url.split("run=")[1]!;
    const run = w.run;
    let ringed = 0;
    for (const page of run.seen.keys()) {
      const answer = await ask(`/practice/frame?run=${token}&page=${page}`);
      expect(answer.status).toBe(200);
      const body = await answer.text();
      expect(body).not.toMatch(/<script(?! type="application)/);
      if (body.includes("data-ring=")) ringed++;
    }
    expect(ringed).toBeGreaterThan(0);
    for (const bad of [run.seen.length, -1, "x"])
      expect((await ask(`/practice/frame?run=${token}&page=${bad}`)).status).toBe(404);
    expect((await ask(`/practice/frame?run=nonsense&page=0`)).status).toBe(404);
  });

  it("can be read as data", async () => {
    const w = await finished();
    const token = w.url.split("run=")[1]!;
    const result = await (await ask(`/practice/receipt.json?run=${token}`)).json();
    expect(result).toMatchObject({ errand: CODE, by: "agent", paid: 0 });
    expect(result.promises.length).toBeGreaterThan(1);
    const none = await ask("/practice/receipt.json?run=made-up");
    expect(none.status).toBe(404);
    expect(await none.json()).toEqual({ error: "no_such_run" });
  });

  it("tells its story in the order it happened", async () => {
    const w = await finished();
    const story = storyOf(w.run)!;
    expect(story.steps.map((s) => s.page)).toEqual(w.run.seen.map((_, i) => i));
    expect(story.steps[0]!.place).toBe("The note");
    expect(story.steps.at(-1)!.did).toEqual(["Filled in the form that says what was done"]);
    expect(story.tills).toBe("No shop kept any money.");
    expect(story.stacking).toBeNull();
    expect(storyOf({ ...w.run, acts: [] })).toBeNull();
  });
});

it("stops writing things down when a day has gone on too long", async () => {
  const w = await new Walker().go(`go/${CODE}`);
  const world = worldOf(CODE);
  await w.go(`hobb/p/${world.errand.near.id}`);
  const page = w.url;
  for (let i = 0; i < MOST_ACTS + 5 && w.status === 200; i++) {
    await w.go(page);
    await w.press("add", { size: "0" });
    if (w.body.includes('value="remove"')) await w.press("remove", { line: "0" });
  }
  const acts = unseal<Run>(KEY, "acts", w.jar.get("errand"))!.acts;
  expect(acts.length).toBeLessThanOrEqual(MOST_ACTS);
  expect(stateAt(world, acts).report).toBeNull();
  await w.go("report");
  await w.press("report", { got: "0" });
  expect(w.url).toMatch(/^\/practice\/receipt\?run=/);
});
