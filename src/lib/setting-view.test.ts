import { afterEach, describe, expect, it, vi } from "vitest";
import {
  settingAsked,
  settingFrom,
  settingLeftOut,
  settingNotRead,
  type BasketSetting,
} from "@/lib/api/basket-setting";
import {
  checkSetting,
  doneWords,
  messageFor,
  nextWords,
  otherAddressNote,
  settingWords,
} from "./setting-view";

const about = { shop: "shop.example", page: null, checked_at: "2026-12-28T09:05:00.000Z" };
const of = (rules: string, page: string | null = null, file = true) =>
  settingFrom({ ...about, page }, { rules, file, read_at: "https://www.shop.example/robots.txt" });
const everyone = (...lines: string[]) => ["User-agent: *", ...lines].join("\n");
const asks = of(everyone("Disallow: /basket", "Disallow: /checkout"));
const some = of("User-agent: ChatGPT-User\nDisallow: /cart");
const whole = of(everyone("Disallow: /"));
const exact = of(everyone("Disallow: /basket"), "/basket");
const none = of(everyone("Disallow: /account"));

describe("the result in words", () => {
  it.each<[BasketSetting, string]>([
    [
      asks,
      "This shop\u2019s website settings ask AI assistants to stay out of its basket or checkout.",
    ],
    [some, "This shop\u2019s website settings ask ChatGPT to stay out of its basket."],
    [whole, "This shop\u2019s website settings ask AI assistants to stay out of the whole shop."],
    [
      exact,
      "This shop\u2019s website settings ask AI assistants to stay out of shop.example/basket.",
    ],
    [
      none,
      "We found nothing in this shop\u2019s website settings that asks AI assistants to stay out of its basket or checkout.",
    ],
    [
      of(everyone("Disallow: /account"), "/basket"),
      "This shop\u2019s website settings do not ask AI assistants to stay out of shop.example/basket.",
    ],
    [
      of(everyone("Disallow: /panier"), "/panier"),
      "This shop\u2019s website settings ask AI assistants to stay out of shop.example/panier.",
    ],
    [settingNotRead(about, "refused"), "We could not read this shop\u2019s website settings."],
    [settingLeftOut(about), "We do not give results about this shop."],
  ])("opens with a plain sentence (%#)", (setting, headline) => {
    expect(settingWords(setting).headline).toBe(headline);
  });

  it("calls the setting a request, and never says that it blocks", () => {
    for (const setting of [asks, some, whole, exact]) {
      const text = Object.values(settingWords(setting)).flat().join(" ");
      expect(text).toMatch(/This is a request, and (?:some assistants|ChatGPT) may ignore it\./);
      expect(text).toContain("may not be able to finish buying.");
      expect(text).not.toMatch(/\bblock|\bban|robots|crawler|\bagents?\b/i);
    }
    expect(settingWords(some).sub[1]).toBe("We found no such request for Claude or Perplexity.");
    expect(settingWords(whole).sub[0]).toContain("will not open any page of the shop");
  });

  it("claims less about a page whose name does not say what it is", () => {
    expect(settingWords(of(everyone("Disallow: /panier"), "/panier")).sub).toEqual([
      "This is a request, and some assistants may ignore it. An assistant that follows it will not open that page.",
    ]);
  });

  it("tells of a similar request beside the page that was typed", () => {
    const both = of(everyone("Disallow: /basket", "Disallow: /checkout"), "/basket");
    expect(settingWords(both).sub[0]).toBe("There is a similar request about its checkout.");
    expect(messageFor(both)).toContain(
      "to stay out of shop.example/basket. There is a similar request about our checkout. I checked",
    );
  });

  it("names who is asked what, when it is not the same for all", () => {
    const one = of(
      "User-agent: Perplexity-User\nDisallow: /\n\nUser-agent: *\nDisallow: /checkout/",
      "/basket",
    );
    const { headline, sub } = settingWords(one);
    expect(headline).toContain("ask Perplexity to stay out of the whole shop.");
    expect(sub[0]).toBe("The settings also ask ChatGPT and Claude to stay out of its checkout.");
    expect(sub.join(" ")).not.toContain("no such request");
    expect(messageFor(one)).toContain(
      "to stay out of the whole shop. The settings also ask ChatGPT and Claude to stay out of our checkout. I checked",
    );
    expect(messageFor(one)).toContain("ChatGPT-User, Claude-User and Perplexity-User");
    const more = of(
      "User-agent: Perplexity-User\nDisallow: /\n\nUser-agent: *\nDisallow: /checkout/",
    );
    expect(settingWords(more).headline).toContain("ask AI assistants to stay out of its checkout.");
    expect(settingWords(more).sub[0]).toBe(
      "The settings also ask Perplexity to stay out of the whole shop.",
    );
    const unsure = of(
      "User-agent: ChatGPT-User\nDisallow: /\nAllow: /en/\n\nUser-agent: *\nDisallow: /cart",
    );
    expect(settingWords(unsure).sub.at(-1)).toBe("We could not tell what they ask of ChatGPT.");
  });

  it("does not call a page open or closed when a slash decides it", () => {
    const { headline, sub } = settingWords(of(everyone("Disallow: /cart/"), "/cart"));
    expect(headline).toBe(
      "The answer depends on whether the page\u2019s address ends with a slash (/).",
    );
    expect(sub).toEqual([
      "This shop\u2019s website settings ask AI assistants to stay out of shop.example/cart/. They do not ask this for shop.example/cart, the page you typed.",
    ]);
    const both = of(everyone("Disallow: /cart/", "Disallow: /checkout"), "/cart");
    expect(settingWords(both).sub.at(-1)).toBe(
      "They do ask AI assistants to stay out of shop.example/cart/, the same address with a slash at the end.",
    );
    expect(messageFor(both)).toContain(
      "to stay out of our checkout. They ask AI assistants to stay out of shop.example/cart/ too. I checked",
    );
    const claude = "User-agent: Claude-User\nDisallow: /cart/\n\nUser-agent: *\nDisallow: /account";
    expect(settingWords(of(claude, "/cart")).sub[0]).toContain("ask Claude to stay out of");
    const mixed = "User-agent: Claude-User\nDisallow: /cart/\n\nUser-agent: *\nDisallow: /checkout";
    expect(messageFor(of(mixed, "/cart"))).toContain(
      "ask ChatGPT and Perplexity to stay out of our checkout. They ask Claude to stay out of shop.example/cart/ too.",
    );
    expect(messageFor(of(mixed, "/cart"))).toContain(
      "the names to allow are ChatGPT-User, Claude-User and Perplexity-User.",
    );
    const without = of(everyone("Disallow: /cart$", "Disallow: /checkout"), "/cart/");
    expect(settingWords(without).sub.at(-1)).toContain("the same address without a slash");
  });

  it("says so when it cannot tell, and asks for the exact page", () => {
    const parts = of(everyone("Disallow: /", "Allow: /en/"));
    const { headline, sub } = settingWords(parts);
    expect(headline).toContain("We could not tell whether");
    expect(sub).toEqual([
      "The settings ask AI assistants to stay out of most of the shop and let them into some parts of it. We could not tell whether the basket is in one of those parts.",
    ]);
    expect(otherAddressNote(parts)).toMatch(
      /^We can check your exact basket page\. Open your basket/,
    );
    expect(nextWords(parts)).toBeNull();
    expect(messageFor(parts)).toBeNull();
  });

  it("answers for the page that was typed beside the answer that goes by names", () => {
    const typed =
      "The settings do not ask AI assistants to stay out of shop.example/panier, the page you typed.";
    expect(settingWords(of(everyone("Disallow: /checkout"), "/panier")).sub[1]).toBe(typed);
    expect(settingWords(of(everyone("Disallow: /account"), "/panier")).sub[0]).toBe(typed);
  });

  it("does not turn a clean result into a promise", () => {
    expect(settingWords(none).sub).toEqual([
      "We checked this one setting, so this does not prove that an assistant could finish an order.",
    ]);
    expect(settingWords(of("", null, false)).sub[0]).toBe(
      "The shop has no settings file, so it does not ask anybody to stay out.",
    );
  });

  it("gives a reason when it could not read the settings", () => {
    const why = (reason: BasketSetting["why"]) =>
      settingWords(settingNotRead(about, reason)).sub[0];
    expect(why("no_site")).toContain("check the spelling");
    expect(why("refused")).toContain("turned our program away");
    expect(why("not_settings")).toContain("a settings file that we could read");
    expect(why("no_answer")).toBe(why(null));
  });

  it("offers the exact page only where it went by names", () => {
    for (const setting of [asks, some, none])
      expect(otherAddressNote(setting)).toContain(
        "paste it into the box called \u201cCheck your shop\u2019s basket\u201d",
      );
    expect(otherAddressNote(of(everyone("Disallow: /account"), "/panier"))).toContain(
      "If the page you typed is not your basket, we can also check your exact basket page.",
    );
    const openBasket = of(everyone("Disallow: /checkout"), "/basket");
    for (const setting of [
      exact,
      openBasket,
      whole,
      of("", null, false),
      settingNotRead(about, "refused"),
      settingLeftOut(about),
    ])
      expect(otherAddressNote(setting)).toBeNull();
  });

  it("says when it looked and what it kept", () => {
    expect(doneWords(asks, false)).toBe(
      "We checked on 28 December 2026. We read the settings file and did not open any other page of the shop. We did not keep this result.",
    );
    expect(doneWords(asks, true)).toContain("did not send them to us");
    expect(doneWords(of("", null, false), false)).toContain("We looked for the settings file");
  });
});

describe("what to do about it", () => {
  it("names what the owner would be letting in, and leaves the choice to them", () => {
    expect(nextWords(asks)).toBe(
      "If you want AI assistants to use your basket, ask your web team to change this setting. If you chose it on purpose, you do not need to do anything.",
    );
    expect(nextWords(some)).toContain("If you want ChatGPT to use your basket,");
    expect(nextWords(whole)).toContain("to use your shop,");
    expect(nextWords(of(everyone("Disallow: /checkout")))).toContain("to use your checkout,");
    expect(nextWords(of(everyone("Disallow: /panier"), "/panier"))).toContain("to open this page,");
  });
  it("says when there is nothing to change, and stays quiet without a result", () => {
    const open = of(everyone("Disallow: /account"), "/basket");
    expect(nextWords(open)).toContain("You do not need to change this setting for this page.");
    expect(nextWords(of("", null, false))).toContain("You do not need to change this setting.");
    // Going by the names of the pages can miss one, so the owner is asked to check the address too.
    expect(nextWords(none)).toContain("also check the exact address of your basket");
    expect(nextWords(none)).not.toContain("You do not need");
    for (const page of ["/cart", "/panier"])
      expect(nextWords(of(everyone(`Disallow: ${page}/`), page))).toContain(
        `If it is shop.example${page}, you do not need to change this setting for this page.`,
      );
    expect(nextWords(settingNotRead(about, "refused"))).toBeNull();
    expect(nextWords(settingLeftOut(about))).toBeNull();
  });
});

describe("the message for the web team", () => {
  it("quotes the lines and asks whether they were meant", () => {
    const message = messageFor(asks)!;
    expect(message).toContain(
      "Our website settings ask AI assistants such as ChatGPT to stay out of our basket or checkout. I checked on 28 December 2026.",
    );
    expect(message).toContain("these are the lines:\nDisallow: /basket\nDisallow: /checkout\n");
    expect(message).toContain(
      "the names to allow are ChatGPT-User, Claude-User and Perplexity-User.",
    );
  });
  it("fits one line, one assistant and one page", () => {
    expect(messageFor(some)).toContain("ask ChatGPT to stay out of our basket.");
    expect(messageFor(some)).toContain("this is the line:\nDisallow: /cart\n");
    expect(messageFor(some)).toContain("the name to allow is ChatGPT-User.");
    expect(messageFor(exact)).toContain("to stay out of shop.example/basket.");
    expect(messageFor(whole)).toContain("to stay out of the whole shop.");
    const many = everyone(..."abcdefg".split("").map((one) => `Disallow: /${one}${one}/cart`));
    expect(messageFor(of(many))).toContain("and these are some of the lines:");
    const its = settingFrom(
      { ...about, shop: "itsashop.example", page: "/cart" },
      {
        rules: everyone("Disallow: /cart"),
        file: true,
        read_at: "https://itsashop.example/robots.txt",
      },
    );
    expect(messageFor(its)).toContain("to stay out of itsashop.example/cart.");
  });
  it("is not written when there is nothing to ask", () => {
    for (const setting of [none, settingNotRead(about, "refused"), settingLeftOut(about)])
      expect(messageFor(setting)).toBeNull();
  });
});

describe("asking our server", () => {
  afterEach(() => vi.unstubAllGlobals());
  const asked = settingAsked("https://www.shop.example/basket?session=private")!;
  const run = (answer: () => Response | Promise<Response>) => {
    const fetcher = vi.fn(async (..._: unknown[]) => answer());
    vi.stubGlobal("fetch", fetcher);
    return {
      fetcher,
      done: checkSetting(asked, new AbortController().signal),
    };
  };

  it("sends the address without the values after it", async () => {
    const { fetcher, done } = run(() => Response.json(exact));
    expect(await done).toEqual({ ok: true, setting: exact });
    const [url, init] = fetcher.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("/api/basket");
    expect(init.body).toBe('{"shop":"www.shop.example/basket?session="}');
  });

  it.each([
    () => Response.json({ error: "temporarily_unavailable" }, { status: 503 }),
    () => Response.json({ surprise: true }),
    () => Response.json({ ...exact, shop: "other.example" }),
    () => new Response("not json"),
    () => Promise.reject(new Error("offline")),
  ])("asks the reader to try again when the answer is no use (%#)", async (answer) => {
    expect(await run(answer).done).toEqual({
      ok: false,
      message: "We could not run the check just now. Please try again in a few minutes.",
    });
  });

  it("asks for a pause after too many checks", async () => {
    const { done } = run(() => Response.json({ error: "rate_limited" }, { status: 429 }));
    expect(await done).toMatchObject({
      ok: false,
      message: expect.stringContaining("wait a minute"),
    });
  });
});
