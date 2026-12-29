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
import { EvidenceHome } from "@/components/home/EvidenceHome";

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
          ? "The shop's website settings (its robots.txt file) ask automated visitors not to open the basket page, /basket."
          : state === "not_tried"
            ? "Our test shopper had already stopped."
            : `The check "${step}" was ${state} at ${shop}.`,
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

function page(answers: BuyAnswer[], check?: boolean) {
  const html = renderToStaticMarkup(
    <ShopperPage answers={answers} limits={recordLimits(answers)} check={check} />,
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

const NAMED = {
  named: [
    { name: "ChatGPT-User", basket: false },
    { name: "OtherBot", basket: false },
  ],
};
const FIVE = [
  answer("tea.example", "OOOOX--", NAMED),
  answer("boots.example", "OOOOO--"),
  answer("lamps.example", "OOO?X--", NAMED),
  answer("maps.example", "OOO??--"),
  answer("pens.example", "OOOOX--", NAMED),
];

describe("the front page of the shopper's visits, as the server draws it", () => {
  it("opens on the commonest outcome with every figure counted from the answers", () => {
    const { html, text } = page(FIVE);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(text).toContain("Can AI assistants buy from your shop?");
    expect(text).toContain(
      "to a product page at 5 online shops. At 3 of the 5, the shop\u2019s website settings ask AI assistants to stay out of the basket. At one, we found nothing in the way. At the other one, we could not be sure.",
    );
    expect(text).toContain(
      "We did this on 26 December 2026. We stopped before the basket and did not buy anything.",
    );
    // The first result is in the page before any script runs: a shop that asks assistants to stay out.
    expect(html).toMatch(/<p class="v-shop">pens\.example<\/p>/);
    expect(text).toContain(
      "This shop\u2019s website settings ask AI assistants to stay out of the basket.",
    );
    expect(text).toContain("The shop may have chosen this on purpose.");
    expect(text).toContain("The request is addressed to ChatGPT, among others.");
    expect(text).toContain(
      "covers /basket . It applies to ChatGPT-User and OtherBot.".replace(" .", "."),
    );
    expect(text).toContain("Results for all 5 shops");
    expect(text).toContain("We did not test adding to the basket or the checkout at any shop.");
    expect(text).toContain(
      "All the shop results on this page come from our own tests of 5 shops on 26 December 2026.",
    );
    expect(html).toContain('href="/about/bot"');
    expect(html).toContain('href="/takedown"');
    // Every link to a part of the page has that part to land on.
    for (const [, id] of html.matchAll(/href="#([^"=]+)"/g)) expect(html).toContain(`id="${id}"`);
  });

  it("offers one record of each outcome, the one on show pressed", () => {
    const { html } = page(FIVE);
    const picks = [
      ...html.matchAll(
        /class="pick" aria-pressed="(true|false)"><span class="pick-name">([^<]+)<\/span>([\s\S]*?)<\/button>/g,
      ),
    ].map((m) => `${m[1]} ${m[2]}: ${m[3]!.replace(/<[^>]+>/g, "").trim()}`);
    expect(picks).toEqual([
      "true pens.example: AI assistants are asked to stay out of the basket",
      "false maps.example: Not sure about the buy button or the basket",
      "false boots.example: We found nothing in the way",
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
      "open:Yes",
      "open:Yes",
      "open:Yes",
      "open:Yes",
      "shut:No",
    ]);
    expect(html).toMatch(/<ol class="steps">/);
    expect(html).toMatch(
      /<label for="shop-input">Is your shop one of the 5 we have tested\?<\/label>/,
    );
  });

  it("offers to check any shop only once that check is open", () => {
    const open = page(FIVE, true);
    expect(open.html).toMatch(/<label for="shop-input">Check your shop’s basket<\/label>/);
    expect(open.html).toContain('aria-describedby="check-help lookup-hint"');
    expect(open.text).toContain("It is free, it takes a few seconds");
    expect(open.text).toContain("type your shop’s address");
    expect(open.text).toContain("Check it");
    const shut = page(FIVE);
    expect(shut.text).not.toMatch(/Check it\b|you do not need to log in|type your shop’s address/);
    expect(shut.html).toContain('aria-describedby="lookup-hint"');
    expect(shut.text).toContain("Look it up");
  });

  it("puts the box ahead of the results, so a phone shows it first", () => {
    const { text } = page(FIVE, true);
    expect(text.indexOf("Check your shop’s basket")).toBeLessThan(
      text.indexOf("We sent our own test shopper"),
    );
  });

  it("asks about the basket and the checkout once a visit has tried them", () => {
    expect(page(FIVE).text).toContain("We did not test adding to the basket or the checkout.");
    const { html, text } = page([answer("tea.example", "OOOOOO?")]);
    expect(html.match(/<li class="step s-/g)).toHaveLength(7);
    expect(text).toContain("Can it reach the checkout without an account?");
    expect(text).toContain("to a product page at 1 online shop. Nothing stopped our test shopper");
    expect(text).toContain("Is your shop the one we have tested?");
    expect(text).toContain("We never buy anything.");
    expect(text).not.toContain("did not press anything");
    expect(text).not.toContain("We did not test");
  });

  it("says honestly that there is nothing to show before the shopper has been anywhere", () => {
    const { html, text } = page([]);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(text).toContain("We have not tested any shops yet.");
    expect(html).not.toContain('id="shop-input"');
    // No link on the empty page points at a part that is not there.
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) expect(html).toContain(`id="${id}"`);
    expect(text).not.toMatch(/\d+ online shops?/);
    expect(html).toContain('href="/takedown"');
  });

  it("keeps a way to every part of the homepage that the site's menu and footer point at", () => {
    const html = renderToStaticMarkup(<EvidenceHome />);
    const parts = new Set([...html.matchAll(/href="\/#([a-z]+)"/g)].map((m) => m[1]!));
    expect([...parts].sort()).toEqual(["check", "faq", "how", "pricing"]);
    for (const part of parts) expect(html).toContain(`id="${part}"`);
  });

  it("names no shop that is not in the answers it was given", () => {
    const { html, text } = page(FIVE);
    const named = text.match(/\b[a-z0-9-]+\.(?:example|com|co\.uk|org|net|io)\b/g) ?? [];
    expect(named.length).toBeGreaterThan(5);
    // The others are the site's own, and the made-up one that shows where robots.txt is kept.
    expect(new Set(named.filter((n) => !n.endsWith(".example")))).toEqual(
      new Set(["legibility.io", "yourshop.co.uk"]),
    );
    expect(html).toContain("<title>Barcode that reads legibility.io</title>");
    // It is also the hint inside the empty box.
    expect(html).toContain('placeholder="yourshop.co.uk"');
  });
});
