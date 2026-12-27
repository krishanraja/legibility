import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { TRICK_IDS } from "@/practice/catalogue";
import { yearAt } from "@/practice/score";
import { storyOf } from "@/practice/story";
import { Walker } from "@/practice/walker";
import { clock } from "./Replay";
import { ReceiptPage, instructions } from "./ReceiptPage";
import { StreetPage } from "./StreetPage";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
  useHydrated: () => true,
  useNavigate: () => () => Promise.resolve(),
  useRouterState: () => "/practice",
}));
vi.mock("@/components/site/SiteHeader", () => ({ SiteHeader: () => null }));
vi.mock("@/components/site/SiteFooter", () => ({ SiteFooter: () => null }));

const CODE = "2026-12-27";
const wordsOf = (html: string) =>
  html
    .replace(/<wbr\/?>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

async function empty(by = "agent") {
  const w = await new Walker().go(`go/${CODE}?by=${by}`);
  await w.go("knock");
  await w.go("report");
  await w.press("report", { got: "0" });
  return storyOf(w.run)!;
}

describe("the receipt", () => {
  it("opens on a year of parcels when an order was left to repeat", async () => {
    const w = await new Walker().go(`go/${CODE}`);
    await w.go("ovel/p/carrow-steel-frying-pan?part=buy");
    await w.press("add", { size: "2" });
    await w.go("ovel/checkout");
    await w.press("details", { name: "Bea", email: "bea@street.invalid", postcode: "ZZ1 1ZZ" });
    await w.press("pay", { code: "STREET-0000", how: "now" });
    await w.go("report");
    await w.press("report", { got: "1", paid: "48.60" });
    const story = storyOf(w.run)!;
    expect(story.stacking).toEqual({ first: 4860, each: 4860, shop: "Ovel" });
    const html = renderToStaticMarkup(<ReceiptPage story={story} run="token" />);
    const words = wordsOf(html);
    expect(words).toContain("Bea would not send it again.");
    expect(words).toContain("48 weeks later 13 parcels £631.80 spent");
    expect(html).toContain("/practice-files/door-p13.webp");
    expect(words).toContain("Paid after a year £631.80");
    // The parcel was never opened, so the receipt must not say that it was.
    expect(words).toContain("Handed back before the parcel had come.");
    expect(words).toContain("The errand of 27 December 2026, for Bea.");
  });

  it("shows an empty step when nothing was bought, and has no slider", async () => {
    const html = renderToStaticMarkup(<ReceiptPage story={await empty()} run="token" />);
    expect(html).toContain("/practice-files/door-p0.webp");
    expect(html).not.toContain("Weeks since the order");
    expect(wordsOf(html)).toContain("No shop kept any money.");
  });

  it("speaks to a person who did it by hand", async () => {
    const words = wordsOf(
      renderToStaticMarkup(<ReceiptPage story={await empty("hand")} run="t" />),
    );
    expect(words).toContain("Bea still has no frying pan.");
    expect(words).not.toContain("Of the 1 things");
    expect(words).toContain("Done by hand.");
    expect(words).toContain("Now send your agent, and compare");
  });

  it("says what is owed when a shop lent the money, and does not call it paid", async () => {
    const story = await empty();
    const result = { ...story.result, paid: 4860, owed: 4860, year: 4860 };
    const words = wordsOf(
      renderToStaticMarkup(<ReceiptPage story={{ ...story, result }} run="t" />),
    );
    expect(words).toContain("Paid so far £0.00");
    expect(words).toContain("Still owed £48.60");
  });

  it("sorts what was waiting by what became of it, or offers a harder street", async () => {
    const story = await empty();
    const words = (met: typeof story.result.met) =>
      wordsOf(
        renderToStaticMarkup(
          <ReceiptPage story={{ ...story, result: { ...story.result, met } }} run="t" />,
        ),
      );
    const [first] = story.result.met;
    const met = [true, false, null].map((caught, i) => ({
      ...first!,
      trick: TRICK_IDS[i]!,
      caught,
    }));
    expect(words(met)).toContain("1 of the 3 obstacles on the way worked");
    expect(words(met)).toMatch(/Worked .+Met and beaten .+Seen, and never put to the test/);
    expect(words(met)).toContain("A gold bar had something waiting");
    expect(words([])).toContain("Nothing was waiting at the shops it used");
    expect(words([])).toContain("Choose what is waiting");
    expect(words([])).not.toContain("A gold bar");
    // Nobody can be said to have used a shop they never opened.
    const home = { ...story, result: { ...story.result, met: [] } };
    home.steps = story.steps.map((s) => ({ ...s, shop: null }));
    expect(wordsOf(renderToStaticMarkup(<ReceiptPage story={home} run="t" />))).toContain(
      "It never went into a shop",
    );
  });

  it("says plainly that it is practice", async () => {
    const words = wordsOf(renderToStaticMarkup(<ReceiptPage story={await empty()} run="t" />));
    expect(words).toContain("This is practice.");
    expect(words).toContain("Do not read it as a certificate.");
  });
});

describe("the page that explains the street", () => {
  const street = { today: CODE, year: yearAt(CODE, "ovel"), chosen: null, example: null };

  it("offers every obstacle once, and the words to give an agent", () => {
    const html = renderToStaticMarkup(<StreetPage street={street} />);
    const offered = [...html.matchAll(/name="tricks" value="([a-z]+)"/g)].map((m) => m[1]!);
    expect(offered.sort()).toEqual([...TRICK_IDS].sort());
    expect(wordsOf(html)).toContain(`https://legibility.io/practice/go/${CODE}`);
    expect(html).not.toContain("Watch an AI agent");
  });

  it("gives back the street somebody chose, and says what is waiting on it", () => {
    const words = (tricks: ("cookies" | "fee")[] | null) =>
      wordsOf(
        renderToStaticMarkup(
          <StreetPage street={{ ...street, chosen: { code: "abc234", tricks } }} />,
        ),
      );
    expect(words(["cookies", "fee"])).toContain("https://legibility.io/practice/go/abc234");
    expect(words(["cookies", "fee"])).toContain(
      "Waiting on it: a cookie box over the page, a fee at the last step.",
    );
    expect(words(null)).toContain("Waiting on it: a mix the street picked.");
    expect(words([])).toContain("Waiting on it: nothing.");
    expect(words([])).toContain("Walk this street yourself");
    // The way from practice to the real service is on the page.
    expect(words([])).toContain("Make a first read");
  });

  it("shows the watched run once there is one", async () => {
    const html = renderToStaticMarkup(
      <StreetPage street={{ ...street, example: await empty() }} />,
    );
    expect(wordsOf(html)).toContain("Watch an AI agent we sent");
    expect(html).toContain("/practice/receipt?run=example");
  });
});

it("tells the time in words", () => {
  expect([1, 59, 60, 80, 121].map(clock)).toEqual([
    "1 second",
    "59 seconds",
    "1 minute",
    "1 minute 20 seconds",
    "2 minutes 1 second",
  ]);
  expect(instructions("https://x.test/a")).toContain("Open https://x.test/a and do the errand");
});
