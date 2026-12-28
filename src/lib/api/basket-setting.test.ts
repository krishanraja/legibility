import { describe, expect, it } from "vitest";
import {
  LONGEST_FILE,
  pageKind,
  readable,
  settingAsked,
  settingFrom,
  settingLeftOut,
  settingNotRead,
  settingPasted,
  settingShape,
} from "./basket-setting";

// Every shop here is made up. No real shop's settings belong in this repository.
const about = { shop: "shop.example", page: null, checked_at: "2026-12-28T09:00:00.000Z" };
const read = (rules: string, page: string | null = null) =>
  settingFrom(
    { ...about, page },
    { rules, file: true, read_at: "https://shop.example/robots.txt" },
  );
const also = (setting: ReturnType<typeof read>) => setting.assistants.map((one) => one.also);
const all = (...lines: string[]) => read(["User-agent: *", ...lines].join("\n"));

describe("what the settings ask", () => {
  it.each([
    ["the basket", ["Disallow: /basket"], "basket"],
    ["the checkout", ["Disallow: /checkout/"], "checkout"],
    ["both", ["Disallow: /cart", "Disallow: /checkout"], "both"],
    ["a basket inside the checkout", ["Disallow: /checkout/cart/"], "basket"],
    ["a wildcard in front", ["Disallow: */basket"], "basket"],
    ["a country in front", ["Disallow: /uk/bag"], "basket"],
    ["an old kind of address", ["Disallow: /shopping_basket.php"], "basket"],
    ["names in capitals", ["Disallow: /*Cart-Show", "Disallow: /*Checkout-Begin"], "both"],
    ["a basket called a trolley", ["Disallow: /trolley$"], "basket"],
    ["a basket in a shop's own part", ["Disallow: /webshop/basket"], "basket"],
    ["a shopping basket", ["Disallow: /shopping/basket"], "basket"],
    ["a quick checkout", ["Disallow: /express-checkout"], "checkout"],
    ["paying in the basket", ["Disallow: /cart/payment"], "checkout"],
    ["a basket in the query", ["Disallow: /index.php?ns=viewcart"], "basket"],
    ["a checkout in the query", ["Disallow: /*route=checkout/"], "checkout"],
    ["the later part of a query", ["Disallow: /index.php?option=com_x&view=cart"], "basket"],
    ["any country in front", ["Disallow: /*/cart", "Disallow: /*/checkout"], "both"],
    ["anything in front", ["Disallow: *miniCart*"], "basket"],
  ])("finds %s", (_, lines, covers) => {
    expect(all(...lines)).toMatchObject({ answer: "asks_all", covers, lines });
  });

  it.each([
    ["a file with nothing about it", ["Disallow: /account"]],
    ["an empty rule", ["Disallow:"]],
    ["a basket let in by name", ["Allow: /basket"]],
    ["the longer rule that lets visitors in", ["Disallow: /cart", "Allow: /cart", "Allow: /"]],
    ["words that only look like it", ["Disallow: /bags/", "Disallow: /basketball"]],
    ["a product range", ["Disallow: /gift-baskets/", "Disallow: /cartridges"]],
    ["goods in a category", ["Disallow: /collections/bag", "Disallow: /garden/trolley/"]],
    ["pictures and scripts", ["Disallow: /images/cart/", "Disallow: /theme/cart.js"]],
    ["help about the checkout", ["Disallow: /help/checkout"]],
    ["emails and lists", ["Disallow: /email/cart", "Disallow: /wishlist/index/cart/"]],
    ["files of the shop's software", ["Disallow: /cdn/checkout", "Disallow: /modules/cart/"]],
    ["the doors of its programs", ["Disallow: /store-api/checkout/cart", "Disallow: /v1/cart"]],
    ["the price of delivery", ["Disallow: /cart/shipping"]],
    ["a button in the query", ["Disallow: /*?controller=cart&add="]],
    ["a button of the basket", ["Disallow: /cart/add", "Disallow: /basket/remove"]],
    ["a shop's own programs", ["Disallow: /rest/V1/cart", "Disallow: /ajax/basket"]],
    ["a line that is not a path", ["Disallow: cart", "Disallow: https://shop.example/cart"]],
    ["a query about something else", ["Disallow: /*?page=2", "Disallow: /*?view=/"]],
    ["the front page alone", ["Disallow: /$"]],
    ["a link that adds to the basket", ["Disallow: /*?add-to-cart=*", "Disallow: /*cart?colour"]],
  ])("makes nothing of %s", (_, lines) => {
    expect(all(...lines)).toMatchObject({
      answer: "does_not_ask",
      covers: null,
      lines: [],
      assistants: [
        { name: "ChatGPT", asked: false, also: null },
        { name: "Claude", asked: false, also: null },
        { name: "Perplexity", asked: false, also: null },
      ],
    });
  });

  it("says who is asked when the shop asks only some", () => {
    const some = read(
      "User-agent: ChatGPT-User\nUser-agent: Claude-User\nDisallow: /cart\n\nUser-agent: *\nDisallow: /admin",
    );
    expect(some).toMatchObject({ answer: "asks_some", covers: "basket" });
    expect(some.assistants.map((a) => a.asked)).toEqual([true, true, false]);
  });

  it("lets an assistant with a section of its own ignore the general one", () => {
    const rules =
      "User-agent: *\nDisallow: /cart\n\nUser-agent: ChatGPT-User\nUser-agent: Claude-User\nUser-agent: Perplexity-User\nAllow: /";
    expect(read(rules).answer).toBe("does_not_ask");
  });

  it("knows a request to stay out of the whole shop from one about its unnamed pages", () => {
    expect(all("Disallow: /", "Disallow: /cart")).toMatchObject({
      answer: "asks_all",
      covers: "shop",
      lines: ["Disallow: /"],
    });
    expect(all("Disallow: /", "Allow: /$", "Allow: /products/")).toMatchObject({
      covers: "both",
      lines: ["Disallow: /"],
    });
    expect(all("Disallow: /", "Allow: /products/").covers).toBe("both");
    expect(all("Disallow: /", "Allow: /cart")).toMatchObject({ covers: "checkout" });
    expect(all("Disallow: /", "Allow: /cart", "Allow: /checkout").answer).toBe("does_not_ask");
    expect(all("Disallow: /", "Allow: /products/", "Disallow: /cart").lines).toEqual([
      "Disallow: /",
      "Disallow: /cart",
    ]);
  });

  it.each(["/*page", "/*-*-", "/*any*", "/*/", "/$"])(
    "does not take a line about some addresses for the whole shop (%s)",
    (line) => {
      expect(all(`Disallow: ${line}`).answer).toBe("does_not_ask");
      expect(all(`Disallow: ${line}`, "Allow: /kettles").answer).toBe("does_not_ask");
    },
  );

  it.each(["/", "*", "/*", "/**", "/*$"])("knows the ways to write every page (%s)", (line) => {
    expect(all(`Disallow: ${line}`)).toMatchObject({
      covers: "shop",
      lines: [`Disallow: ${line}`],
    });
  });

  it("does not guess when the basket may be in a part that is let in", () => {
    for (const part of ["/en/", "/fr-fr/", "/shop", "/webshop/", "/online/", "/*/"])
      expect(all("Disallow: /", `Allow: ${part}`)).toMatchObject({
        answer: "not_known",
        why: "some_parts",
        covers: null,
      });
    expect(all("Disallow: /", "Allow: /en/", "Disallow: /en/cart").covers).toBe("basket");
    for (const part of ["/en/$", "/about", "/robots.txt"])
      expect(all("Disallow: /", `Allow: ${part}`).covers).toBe("both");
  });

  it("knows an assistant by its name when the shop writes a version after it", () => {
    expect(read("User-agent: ChatGPT-User/1.0\nDisallow: /cart")).toMatchObject({
      answer: "asks_some",
      covers: "basket",
    });
    expect(
      read("User-agent: *\nDisallow: /cart\n\nUser-agent: ChatGPT-User/1.0\nAllow: /")
        .assistants[0],
    ).toEqual({ name: "ChatGPT", asked: false, also: null });
  });

  it("says the most that is true of every assistant asked", () => {
    const of = (chatgpt: string, claude: string, rest: string) =>
      read(
        `User-agent: ChatGPT-User\n${chatgpt}\n\nUser-agent: Claude-User\n${claude}\n\nUser-agent: *\n${rest}`,
      ).covers;
    expect(of("Disallow: /", "Disallow: /cart", "Disallow: /cart")).toBe("basket");
    expect(of("Disallow: /", "Disallow: /checkout", "Disallow: /")).toBe("checkout");
    expect(of("Disallow: /cart", "Disallow: /checkout", "Disallow: /")).toBe("both");
  });

  it("shows a few lines of a long file and cuts a very long one", () => {
    const many = all(
      ...Array.from({ length: 60 }, (_, i) => `Disallow: /${"a".repeat(i ? 1 : 300)}${i}/cart`),
      `Disallow: /${"a".repeat(500)}/cart`,
    );
    expect(many.lines).toHaveLength(6);
    expect(many.lines[0]).toHaveLength(161);
    expect(settingShape.safeParse(many).success).toBe(true);
    expect(many.more_lines).toBe(true);
    const countries = "abcdefg".split("").map((one) => `/${one}${one}/`);
    const { covers, lines } = all(
      ...countries.map((one) => `Disallow: ${one}cart`),
      ...countries.map((one) => `Disallow: ${one}checkout`),
    );
    expect(covers).toBe("both");
    expect(lines.filter((line) => line.endsWith("checkout"))).toHaveLength(3);
  });

  // Anybody can host a file made to keep our server busy, and type its address.
  it("reads the worst file it accepts quickly", () => {
    const lines = Array.from({ length: 4_900 }, (_, i) => `Disallow: /*a*b*a*b${i}`);
    const pages = Array.from({ length: 90 }, (_, i) => `Disallow: /${"ab".repeat(180)}${i}/cart`);
    const worst = ["User-agent: *", ...lines, ...pages].join("\n");
    expect(readable(worst)).toBe(true);
    const spaces = `User-agent: *\nDisallow: /a${" ".repeat(400_000)}x`;
    const started = performance.now();
    read(worst);
    read(spaces);
    readable(spaces);
    expect(performance.now() - started).toBeLessThan(3_000);
  });
});

describe("the exact page", () => {
  it("judges only the address given", () => {
    const rules = "User-agent: *\nDisallow: /basket/\nDisallow: /checkout";
    expect(read("User-agent: *\nDisallow: /basket/", "/cart")).toMatchObject({
      answer: "does_not_ask",
      page: "/cart",
    });
    expect(read(rules, "/checkout/start")).toMatchObject({
      answer: "asks_all",
      covers: "checkout",
      lines: ["Disallow: /checkout", "Disallow: /basket/"],
    });
    expect(also(read(rules, "/checkout/start"))).toEqual(["basket", "basket", "basket"]);
    expect(read("User-agent: *\nDisallow: /", "/cart").covers).toBe("shop");
    expect(read("User-agent: *\nDisallow: /\nAllow: /products/", "/cart").covers).toBe("basket");
  });

  it("tells when only the same address with or without a slash is closed", () => {
    const of = (page: string, ...lines: string[]) =>
      read(["User-agent: *", ...lines].join("\n"), page);
    expect(of("/cart", "Disallow: /cart/", "Allow: /cart$")).toMatchObject({
      answer: "does_not_ask",
      page: "/cart",
      twin: "/cart/",
      lines: ["Disallow: /cart/"],
    });
    expect(of("/cart/", "Disallow: /cart$")).toMatchObject({ covers: null, twin: "/cart" });
    expect(of("/cart?step=2", "Disallow: /cart/").twin).toBe("/cart/");
    expect(of("/cart", "Disallow: /cart/", "Disallow: /checkout/")).toMatchObject({
      covers: "checkout",
      page: null,
      open_page: "/cart",
      twin: "/cart/",
      lines: ["Disallow: /checkout/", "Disallow: /cart/"],
    });
    expect(of("/panier", "Disallow: /panier/")).toMatchObject({
      page: null,
      open_page: "/panier",
      twin: "/panier/",
    });
    expect(of("/cart", "Disallow: /cart").twin).toBeNull();
    expect(of("/cart.php", "Disallow: /cart.php/").twin).toBeNull();
    expect(of("/?route=checkout/cart", "Disallow: /cart").twin).toBeNull();
  });

  it("judges what comes after a question mark, and shows it only when it matters", () => {
    expect(read("User-agent: *\nDisallow: /*?", "/cart?action=show")).toMatchObject({
      covers: "basket",
      page: "/cart?action=show",
    });
    expect(read("User-agent: *\nDisallow: /cart", "/cart?action=show").page).toBe("/cart");
    const code = "User-agent: *\nAllow: /index.php?app=uk0&ns=viewcart\nDisallow: /*?";
    expect(read(code, "/index.php?app=uk0&ns=viewcart")).toMatchObject({
      answer: "does_not_ask",
      page: "/index.php?app=uk0&ns=viewcart",
    });
    expect(read(code, "/index.php?app=fr0&ns=viewcart").covers).toBe("basket");
  });

  it("says what else each assistant is asked, beside a page that is closed", () => {
    const rules = "User-agent: *\nDisallow: /account\nDisallow: /cart\nDisallow: /checkout";
    expect(also(read(rules, "/account"))).toEqual(["both", "both", "both"]);
    expect(also(read(rules, "/cart"))).toEqual(["checkout", "checkout", "checkout"]);
    const one = "User-agent: Perplexity-User\nDisallow: /\n\nUser-agent: *\nDisallow: /checkout/";
    const result = read(one, "/basket");
    expect(result).toMatchObject({ answer: "asks_some", covers: "shop", page: "/basket" });
    expect(result.assistants.map(({ asked }) => asked)).toEqual([false, false, true]);
    expect(also(result)).toEqual(["checkout", "checkout", null]);
    expect(result.lines).toEqual(["Disallow: /", "Disallow: /checkout/"]);
    expect(also(read("User-agent: *\nDisallow: /", "/cart"))).toEqual([null, null, null]);
  });

  it("tells which assistant it could not tell about", () => {
    const rules =
      "User-agent: ChatGPT-User\nDisallow: /\nAllow: /en/\n\nUser-agent: *\nDisallow: /cart";
    const result = read(rules);
    expect(result).toMatchObject({ answer: "asks_some", covers: "basket", why: null });
    expect(result.assistants.map(({ asked }) => asked)).toEqual([null, true, true]);
  });

  it("does not clear the others when one assistant is kept out of any page typed", () => {
    const rules =
      "User-agent: ChatGPT-User\nDisallow: /\n\nUser-agent: *\nDisallow: /cart\nDisallow: /checkout";
    expect(read(rules, "/products/kettle")).toMatchObject({
      answer: "asks_all",
      covers: "both",
      page: null,
      open_page: null,
    });
  });

  it("answers for a basket in a part of the shop that is let in", () => {
    const rules = "User-agent: *\nDisallow: /\nAllow: /en/";
    expect(read(rules, "/en/basket")).toMatchObject({ answer: "does_not_ask", page: "/en/basket" });
    expect(read(rules, "/basket")).toMatchObject({ answer: "asks_all", covers: "basket" });
  });

  it("answers for a page whose name says nothing, when a visitor is asked to stay out of it", () => {
    expect(read("User-agent: *\nDisallow: /panier", "/panier")).toMatchObject({
      answer: "asks_all",
      covers: "page",
      page: "/panier",
      open_page: null,
      lines: ["Disallow: /panier"],
    });
    expect(
      read("User-agent: ChatGPT-User\nDisallow: /panier\n\nUser-agent: *\nDisallow: /", "/panier"),
    ).toMatchObject({ answer: "asks_all", covers: "page" });
  });

  it("tells the owner of an open basket that the checkout is closed", () => {
    expect(read("User-agent: *\nDisallow: /checkout\nDisallow: /old/cart", "/cart")).toMatchObject({
      answer: "asks_all",
      covers: "checkout",
      page: null,
      open_page: "/cart",
      lines: ["Disallow: /checkout"],
    });
    expect(read("User-agent: *\nDisallow: /cart", "/checkout")).toMatchObject({
      covers: "basket",
      open_page: "/checkout",
    });
  });

  it("goes by the names when that page is open, and says so beside the answer", () => {
    expect(read("User-agent: *\nDisallow: /checkout", "/products/bag")).toMatchObject({
      answer: "asks_all",
      covers: "checkout",
      page: null,
      open_page: "/products/bag",
    });
  });
});

describe("what was typed", () => {
  it("keeps the shop and the page, and leaves out what may be private", () => {
    expect(settingAsked(" HTTPS://www.Shop.example/Cart?session=1 ")).toEqual({
      shop: "shop.example",
      host: "www.shop.example",
      page: "/Cart?session=",
    });
    expect(settingAsked("shop.example/kettles/blue")?.page).toBe("/kettles/blue");
    const page = "/index.php?app=uk0&customer=&pin=&route=checkout/cart&note=";
    const typed =
      "/index.php?app=uk0&customer=smith&pin=4821&route=checkout%2Fcart&note=a+long+note";
    for (const one of [typed, page]) expect(settingAsked(`shop.example${one}`)?.page).toBe(page);
    for (const typed of ["/cart?a[b]=1", "/cart?", "/cart?#top"])
      expect(settingAsked(`shop.example${typed}`)?.page).toBe("/cart?");
    expect(settingAsked("shop.example/cart?utm_source=mail&gclid=1")?.page).toBe("/cart");
    expect(settingAsked("shop.example/?utm_source=mail&id=1")?.page).toBeNull();
    expect(settingAsked("shop.example/?route=checkout/cart")?.page).toBe("/?route=checkout/cart");
    expect(settingAsked("shop.example/")?.page).toBeNull();
    expect(settingAsked(`shop.example/${"a/".repeat(300)}cart`)?.page).toBeNull();
    expect(settingAsked("a kettle shop")).toBeNull();
    expect(settingAsked(7)).toBeNull();
  });

  it("tells a basket from a checkout by its name", () => {
    expect(pageKind("/en/my-bag")).toBe("basket");
    expect(pageKind("/onestepcheckout/")).toBe("checkout");
    expect(pageKind("/checkout/cart/")).toBe("basket");
    expect(pageKind("/cart/checkout")).toBe("checkout");
    expect(pageKind("/en-gb/basket/view")).toBe("basket");
    for (const other of ["/", "/index", "/checkout/thank-you"]) expect(pageKind(other)).toBeNull();
  });
});

describe("settings the reader pasted", () => {
  const asked = { shop: "shop.example", host: "www.shop.example", page: null };
  it("reads them like the shop's own file", () => {
    expect(settingPasted(asked, "User-agent: *\r\nDisallow: /cart\r\n")).toMatchObject({
      shop: "shop.example",
      answer: "asks_all",
      read_at: "https://www.shop.example/robots.txt",
    });
  });
  it.each([
    "",
    "  \n ",
    "<html>Not found</html>",
    "Our shop is closed today",
    "User-agent: * Disallow: /cart",
    `User-agent: *${"\n".repeat(6_000)}Disallow: /cart`,
    `User-agent: *\nDisallow: /${"a".repeat(LONGEST_FILE)}`,
  ])("will not judge text that is not settings (%#)", (text) =>
    expect(settingPasted(asked, text)).toBeNull(),
  );
});

it("says nothing about a shop it could not read or was asked to leave out", () => {
  const blank = {
    open_page: null,
    twin: null,
    covers: null,
    assistants: [],
    lines: [],
    more_lines: false,
    file: false,
    read_at: null,
  };
  const notRead = settingNotRead(about, "refused");
  const left = settingLeftOut(about);
  expect(notRead).toEqual({ ...about, ...blank, answer: "not_known", why: "refused" });
  expect(left).toEqual({ ...about, ...blank, answer: "left_out", why: null });
  for (const one of [notRead, left]) expect(settingShape.safeParse(one).success).toBe(true);
});
