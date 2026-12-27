import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  STEPS,
  buyAnswer,
  recordLimits,
  visitRow,
  type BuyAnswer,
  type VisitRow,
} from "@/lib/api/shop-visit";
import { ShopperPage } from "./ShopperPage";

type LinkProps = { to: string; hash?: string; id?: string; children: ReactNode };
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, hash, id, children }: LinkProps) => (
    <a href={hash ? `${to}#${hash}` : to} id={id}>
      {children}
    </a>
  ),
  useHydrated: () => true,
  useNavigate: () => () => Promise.resolve(),
}));

// Every shop here is made up. No real shop's name or result belongs in this repository.
const STATE = { O: "open", X: "shut", "?": "unclear", "-": "not_tried" } as const;

/** A visit written as seven letters, one a step: O open, X shut, ? unclear, - not tried. */
function answer(shop: string, letters: string, more: Partial<VisitRow> = {}): BuyAnswer {
  const doors = STEPS.map((step, i) => {
    const state = STATE[letters[i] as keyof typeof STATE];
    return {
      step,
      state,
      why:
        step === "basket_rules" && state === "shut"
          ? "The shop's rules for robots ask machines not to open /basket. A shopper that obeys them stops here."
          : state === "not_tried"
            ? "Not reached."
            : `The step "${step}" was ${state} at ${shop}.`,
    };
  });
  const row = visitRow.parse({
    url: `https://www.${shop}/p/blue-kettle`,
    shop,
    at: "2026-12-26T18:28:11.000Z",
    agent: "ExampleBot/1.0 (+https://bot.example/about)",
    doors,
    stopped: doors.find((d) => d.state === "shut")?.step ?? null,
    facts: { agentDoor: false, cookieBox: true, name: "Blue Kettle" },
    ...more,
  });
  return buyAnswer(shop, row, Date.parse("2026-12-27T00:00:00.000Z"));
}

function page(answers: BuyAnswer[]) {
  const html = renderToStaticMarkup(
    <ShopperPage answers={answers} limits={recordLimits(answers)} />,
  );
  const text = html
    .replace(/<datalist[\s\S]*?<\/datalist>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
  return { html, text };
}

const FIVE = [
  answer("tea.example", "OOOOX--", {
    named: [
      { name: "FirstBot", basket: false },
      { name: "SecondBot", basket: false },
    ],
  }),
  answer("boots.example", "OOOOO--"),
  answer("lamps.example", "OOO?X--"),
  answer("maps.example", "OOO??--"),
  answer("pens.example", "OOOOX--"),
];

describe("the front page of the shopper's visits, as the server draws it", () => {
  it("opens on the commonest outcome with every figure counted from the answers", () => {
    const { html, text } = page(FIVE);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(text).toContain("An AI shopper went to 5 online shops. This is where it stopped.");
    expect(text).toContain(
      "At 3 of the 5 it stopped at the basket, where the shop\u2019s own rules for robots ask machines to keep out; at 1 every step it checked was open; and at 1 it could not tell.",
    );
    expect(text).toContain(
      "One visit to each shop, on 26 December 2026. Steps 6 and 7 were not tried at any shop. The shops were chosen for letting a named reader in.",
    );
    expect(text).toContain("All five limits.");
    // The first record is in the page before any script runs: a shop stopped at the basket.
    expect(html).toMatch(/<span class="v-name">pens\.example<\/span>/);
    expect(text).toContain(
      "The shopper stopped at step 5 of 7, the basket, as the shop\u2019s own rules ask.",
    );
    expect(text).toContain(
      "A shop is free to set that rule, and a shopper that obeys it stops here.",
    );
    expect(text).toContain("1 of the 5 shops were open at every step the shopper could check.");
    expect(text).toContain("The count across all 5 shops, 26 December 2026");
    expect(text).toContain("This page makes no claim about any other shop or any other day.");
    expect(html).toContain('href="/about/bot"');
    expect(html).toContain('href="/takedown"');
    // Every link to a part of the page has that part to land on.
    for (const [, id] of html.matchAll(/href="#([^"=]+)"/g)) expect(html).toContain(`id="${id}"`);
  });

  it("offers one record of each outcome, the one on show pressed", () => {
    const { html } = page(FIVE);
    const picks = [
      ...html.matchAll(/class="pick" aria-pressed="(true|false)" aria-label="([^"]+)"/g),
    ].map((m) => `${m[1]} ${m[2]}`);
    expect(picks).toEqual([
      "true pens.example: stopped at the basket by the shop\u2019s rules",
      "false maps.example: no step shut, 2 unclear",
      "false boots.example: open at all 5 checked steps",
    ]);
  });

  it("tells every state in words beside its mark, and lists the steps as a list", () => {
    const { html } = page(FIVE);
    const steps = [
      ...html.matchAll(
        /<li class="step s-(\w+)[^"]*">[\s\S]*?<span class="state">([^<]+)<\/span>/g,
      ),
    ];
    expect(steps.map((m) => `${m[1]}:${m[2]}`)).toEqual([
      "open:open",
      "open:open",
      "open:open",
      "open:open",
      "shut:shut",
    ]);
    expect(html).toMatch(/<ol class="steps">/);
    expect(html).toMatch(/<h3 class="part-name" id="part-untried">Not tried in this trial<\/h3>/);
    expect(html.match(/<ol class="untried">[\s\S]*?<\/ol>/)![0].match(/<li>/g)).toHaveLength(2);
    expect(html).toMatch(/<label for="shop-input">Type your shop\u2019s address<\/label>/);
  });

  it("draws steps 6 and 7 with the checked steps once a visit has tried them", () => {
    const { html, text } = page([answer("tea.example", "OOOOOO?")]);
    expect(html.match(/<li class="step s-/g)).toHaveLength(7);
    expect(html).not.toContain("Not tried in this trial");
    expect(text).toContain("An AI shopper went to 1 online shop. This is where it stopped.");
    expect(text).toContain("It could not tell.");
    expect(text).not.toContain("pressed nothing");
    expect(text).toContain(
      "The shopper never pays, so none of these answers says that a purchase went through.",
    );
    expect(text).not.toMatch(/Steps? [\d and]+ w(as|ere) not tried/);
  });

  it("says honestly that there is nothing to show before the shopper has been anywhere", () => {
    const { html, text } = page([]);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(text).toContain("The shopper has not visited any shop yet.");
    expect(html).not.toContain('id="shop-input"');
    // No link on the empty page points at a part that is not there.
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) expect(html).toContain(`id="${id}"`);
    expect(text).not.toMatch(/\d+ online shops?/);
    expect(html).toContain('href="/takedown"');
  });

  it("keeps a way to every part of the homepage that the site's menu and footer point at", () => {
    const { html } = page(FIVE);
    const parts = new Set([...html.matchAll(/href="\/#([a-z]+)"/g)].map((m) => m[1]!));
    expect([...parts].sort()).toEqual(["check", "faq", "method", "pricing"]);
    for (const part of parts) expect(html).toContain(`<a href="/check#${part}" id="${part}">`);
  });

  it("names no shop that is not in the answers it was given", () => {
    const { html, text } = page(FIVE);
    const named = text.match(/\b[a-z0-9-]+\.(?:example|com|co\.uk|org|net|io)\b/g) ?? [];
    expect(named.length).toBeGreaterThan(5);
    // The one other address is the site's own, in the title of the barcode across the top.
    expect(named.filter((n) => !n.endsWith(".example"))).toEqual(["legibility.io"]);
    expect(html).toContain("<title>Barcode that reads legibility.io</title>");
    // The one address written in the page itself is the hint inside the empty box.
    expect(html).toContain('placeholder="yourshop.co.uk"');
  });
});
