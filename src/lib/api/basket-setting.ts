// What a shop's website settings (its robots.txt file) ask of the AI assistants people shop with: may
// they open the basket and the checkout, or are they asked to stay out? It reads the settings and
// nothing else, so it says what the shop asks. Whether an assistant can buy there is a different
// question, and only our test shopper answers it (shop-visit.ts).
//
// Rules only, and no secrets, so the browser can use them too. basket-setting.server.ts fetches the
// file, and src/lib/setting-view.ts puts the result in a shop owner's words.
//
// Anybody can write the text these rules read, and anybody can ask our server to read it. So the text
// is read line by line, once, and there is a limit to its length and to the pages looked for in it.
import * as z from "zod/mini";
import { robotsLines, rulesFor, settles, usableRobots, type RobotsRule } from "./readability";
import { shopOf } from "./shop-visit";

/** The name each assistant gives when a person asks it to open a page, as its maker publishes it. */
export const ASSISTANTS = [
  { name: "ChatGPT", visitor: "ChatGPT-User" },
  { name: "Claude", visitor: "Claude-User" },
  { name: "Perplexity", visitor: "Perplexity-User" },
] as const;

/** The longest settings file we read, in characters and in lines. Google stops at about this length. */
export const LONGEST_FILE = 500_000;
const MOST_RULES = 5_000;
/** The longest address we look at, and the most basket or checkout addresses in one file. */
const LONGEST_PAGE = 400;
const MOST_PAGES = 15;

type Kind = "basket" | "checkout";

const BEFORE =
  "(?:view|show|my|your|mini|shopping|go-?to|one-?(?:step|page)|secure|express|quick|guest)";
const AFTER = "(?:show|view|index|home|page|overview|summary|details?|begin|start|login)";
const partOf = (words: string) => new RegExp(`^(?:${BEFORE}-?)*(?:${words})(?:-?${AFTER})*$`);
const BASKET = partOf("cart|basket|bag|trolley");
const CHECKOUT = partOf("checkouts?");
/** Words that are also things a shop sells. They mean the basket only at the front of an address. */
const ALSO_SOLD = /^(?:basket|bag|trolley)$/;
/** What may stand in front of those: a country or language, or how the shop's software files its pages. */
const IN_FRONT =
  /^(?:[a-z]{2}(?:-[a-z]{2})?|(?:e-?|web-?|online-?)?(?:shop|stores?)|shopping|online|int|web|webapp|public|session|secure|customer|account|checkout|orders?)$/;
/** What may follow the name of the page and still be the same page, or a later step of a checkout. */
const MORE_OF_IT = new RegExp(`^${AFTER}$`);
const STEP = /^(?:one-?page|one-?step|guest|customer|shipping|delivery|payment|billing|address)$/;
/** The one step that makes "/cart/payment" part of the checkout. "/cart/shipping" gives a price. */
const PAYING = /^(?:payment|billing)$/;
/** Parts of a shop that hold goods, pictures, help or programs. No basket page is inside them. */
const ELSEWHERE =
  /^(?:rest|(?:[a-z0-9]+-)*api|v\d+|widgets?|print|rss|feeds?|ajax|graphql|wp-[a-z]+|json|cdn(?:-[a-z]+)?|assets?|static|dist|build|images?|img|css|js|scripts?|styles?|media|fonts?|files?|uploads?|downloads?|modules?|plugins?|themes?|templates?|skins?|includes?|lib|vendor|e?-?mails?|newsletters?|wishlists?|compare|reviews?|help|faqs?|support|blogs?|news|articles?|guides?|advice|collections?|categor(?:y|ies)|products?|catalog(?:ue)?s?|brands?|search)$/;
const NOT_A_PAGE = /\.(?:js|css|json|xml|txt|png|jpe?g|gif|svg|webp|ico|woff2?)$/i;
/** Older shop software names the page after a question mark: "/index.php?route=checkout/cart". */
const PAGE_KEY = "(?:route|controller|main_page|page|ns|view|option|dispatch|fuseaction|action)";
/** Less usual names for it. They mean a page only when a basket or a checkout follows. */
const ODD_KEY = "(?:cl|mod|module|pg|target|_a|do|act|section|screen)";
const PAGE_IN_QUERY = new RegExp(`(?:^|[?&/*])((?:${PAGE_KEY}|${ODD_KEY})=([\\w./-]{1,60}))`, "gi");

/** One part of an address as plain lower-case words: "shopping_basket.php" and "Cart-Show" alike. */
const plainPart = (part: string) =>
  part
    .replace(/\.[a-z]{2,5}$/i, "")
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .replace(/_/g, "-")
    .toLowerCase();

const wordKind = (part: string): Kind | null =>
  BASKET.test(part) ? "basket" : CHECKOUT.test(part) ? "checkout" : null;

/** The page an address names after its question mark, when that is a basket or a checkout. */
function pageInQuery(address: string): { kind: Kind; words: string; rest: string } | null {
  for (const found of address.matchAll(PAGE_IN_QUERY)) {
    // "shopping_cart", "checkout/cart" and "checkout.cart" all name the page last.
    const last = found[2]!.replace(/[/.]+$/, "").replace(/^.*[/.]/, "");
    const kind = wordKind(plainPart(last));
    if (kind) return { kind, words: found[1]!, rest: address.slice(found.index + found[0].length) };
  }
  return null;
}

/** Which kind of page a path is, going by its name. */
function pathKind(path: string): Kind | null {
  if (NOT_A_PAGE.test(path)) return null;
  const parts = path.split("/").filter(Boolean).map(plainPart);
  if (parts.some((part) => ELSEWHERE.test(part))) return null;
  // "/checkout/cart" is a basket and "/cart/checkout" is a checkout: the last name counts.
  let at = parts.length - 1;
  while (at >= 0 && (MORE_OF_IT.test(parts[at]!) || STEP.test(parts[at]!))) at--;
  const kind = at < 0 ? null : wordKind(parts[at]!);
  const behind = parts.slice(at + 1);
  if (kind === "basket" && behind.some((part) => PAYING.test(part))) return "checkout";
  // "/cart/shipping" is a tool of the basket, and "/checkout/shipping" is a step of the checkout.
  if (kind === "basket" && !behind.every((part) => MORE_OF_IT.test(part))) return null;
  return kind &&
    ALSO_SOLD.test(parts[at]!) &&
    !parts.slice(0, at).every((part) => IN_FRONT.test(part))
    ? null
    : kind;
}

/** Which kind of page a reader's address is: the basket, the checkout, or neither. */
export const pageKind = (page: string): Kind | null =>
  pageInQuery(page)?.kind ?? pathKind(page.split("?")[0]!);

/** Which kind of page a line of the settings is about. In a line, "*" stands for anything. */
function lineKind(pattern: string): Kind | null {
  if (pattern.length > LONGEST_PAGE || !/^[/*]/.test(pattern)) return null;
  const inQuery = pageInQuery(pattern);
  // With more behind it, as in "?controller=cart&add=", the line is about using the page.
  if (inQuery) return /^[*$]*$/.test(inQuery.rest) ? inQuery.kind : null;
  const path = pattern.replace(/\$$/, "").replace(/\*/g, "");
  // "/*cart?colour" is about the basket only with something added to its address.
  return path.includes("?") ? null : pathKind(path);
}

/** An address that a line of the settings covers, to ask which line settles it. */
function addressUnder(pattern: string): string {
  const plain = pattern.replace(/\$$/, "");
  const short = plain.replace(/\*/g, "");
  const address = short.startsWith("/") ? short : `/${short}`;
  return address.includes("//") ? plain.replace(/^\*/, "").replace(/\*/g, "any") : address;
}

/** "page": the exact page the reader typed, when its name does not say what it is. */
export type Covers = Kind | "both" | "shop" | "page";

interface Asked {
  /** The pages this visitor is asked to stay out of. Null when the settings ask nothing of it. */
  covers: Covers | null;
  /** The lines that ask, one list for each kind of page. */
  lines: string[][];
  /** The settings close most of the shop, and may let this visitor into the part with the basket. */
  unsure?: boolean;
}

const barredBy = (rules: readonly RobotsRule[], path: string) => {
  const rule = settles(rules, path);
  return rule && !rule.allow ? `Disallow: ${rule.pattern}` : null;
};

/** The ways to write "every page". "/$" is the front page alone. */
const EVERY_PAGE = ["/", "*", "/*", "*/", "*/*", "*$", "/*$", "*/*$"];
const isEveryPage = (rule: RobotsRule) =>
  EVERY_PAGE.includes(rule.pattern.replace(/\*+/g, "*").slice(0, 5));

/** The line that keeps a visitor out of every page the settings do not name, and what that leaves. */
function general(rules: readonly RobotsRule[]) {
  const all = barredBy(rules.filter(isEveryPage), "/any");
  // The whole shop is closed to a visitor only when nothing in it is let in by name.
  return { all, whole: all !== null && !rules.some((rule) => rule.allow) };
}

/** "/en/" and "/shop/" may hold the basket. "/products/" and "/about" do not. */
const mayHoldBasket = ({ allow, pattern }: RobotsRule) =>
  allow &&
  !pattern.endsWith("$") &&
  pattern
    .replace(/\*/g, "")
    .split("/")
    .filter(Boolean)
    .every((part) => IN_FRONT.test(plainPart(part)));

/** What the settings ask about one exact page. */
function askedOfPage(rules: readonly RobotsRule[], page: string): Asked {
  const line = barredBy(rules, page);
  if (!line) return { covers: null, lines: [] };
  return { covers: general(rules).whole ? "shop" : (pageKind(page) ?? "page"), lines: [[line]] };
}

/**
 * What the settings ask about the basket and the checkout, going by the names of the pages. `known`
 * is the kind of page the reader gave us the address of: that answer is settled without a guess.
 */
function askedByName(rules: readonly RobotsRule[], known: Kind | null): Asked {
  const { all, whole } = general(rules);
  if (whole) return { covers: "shop", lines: [[all!]] };
  const lines: string[][] = all ? [[all]] : [];
  const closed: Kind[] = [];
  let unsure = false;
  for (const kind of ["basket", "checkout"] as const) {
    if (kind === known) continue;
    const named = new Set(
      rules.filter((rule) => lineKind(rule.pattern) === kind).map((r) => r.pattern),
    );
    const barring = [...named]
      .slice(0, MOST_PAGES)
      .map((one) => barredBy(rules, addressUnder(one)));
    const found = barring.filter((line) => line !== null);
    // One line that covers every page covers the basket and the checkout too, unless the settings
    // let visitors into them by name.
    if (all ? found.length < barring.length : !found.length) continue;
    if (!barring.length && rules.some(mayHoldBasket)) {
      unsure = true;
      continue;
    }
    closed.push(kind);
    lines.push(found);
  }
  if (!closed.length) return { covers: null, lines: [], unsure };
  return { covers: closed.length > 1 ? "both" : closed[0]!, lines };
}

/** One line from each list in turn, so a long list leaves room for the others. */
function inTurn(lists: readonly string[][]): string[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  const turns = Array.from({ length: longest }, (_, i) => lists.flatMap((list) => list[i] ?? []));
  return [...new Set(turns.flat())];
}

/** The most lines of a shop's settings we show, and the longest line. */
const MOST_LINES = 6;
const LONGEST_LINE = 160;

const pageShape = z.nullable(z.string().check(z.maxLength(LONGEST_PAGE)));

export const settingShape = z.strictObject({
  shop: z.string().check(z.refine((shop) => shopOf(shop) === shop)),
  /** "left_out": the shop asked us not to give results about it. */
  answer: z.enum(["asks_all", "asks_some", "does_not_ask", "not_known", "left_out"]),
  /** The page the answer is about, when the reader typed one. Null when it goes by the names of pages. */
  page: pageShape,
  /** A page the reader typed that nobody is asked to stay out of, beside an answer that goes by names. */
  open_page: pageShape,
  /** The page typed with or without its last "/", when only that is closed, and who is asked. */
  twin: z.nullable(
    z.strictObject({
      page: z.string().check(z.maxLength(LONGEST_PAGE + 1)),
      assistants: z.array(z.string()),
    }),
  ),
  covers: z.nullable(z.enum(["basket", "checkout", "both", "shop", "page"])),
  assistants: z.array(
    z.strictObject({
      name: z.string(),
      /** Null when we could not tell. */
      asked: z.nullable(z.boolean()),
      /** What else it is asked to stay out of, beside what the answer says of them all. */
      also: z.nullable(z.enum(["basket", "checkout", "both", "shop"])),
    }),
  ),
  /** The lines that ask, as the shop wrote them. */
  lines: z.array(z.string().check(z.maxLength(LONGEST_LINE + 1))).check(z.maxLength(MOST_LINES)),
  /** Whether the file has more of these lines than we show. */
  more_lines: z.boolean(),
  /** Whether the shop has a settings file at all. */
  file: z.boolean(),
  /** Where the settings were read, such as https://www.shop.example/robots.txt. */
  read_at: z.nullable(z.string()),
  /** Why there is no answer. "some_parts": the settings close the shop and let visitors into parts. */
  why: z.nullable(z.enum(["no_site", "refused", "no_answer", "not_settings", "some_parts"])),
  checked_at: z.iso.datetime(),
});
export type BasketSetting = z.infer<typeof settingShape>;

export interface AskedAbout {
  shop: string;
  /** The address as typed, which may start with "www.". */
  host: string;
  /** The page of the shop that was typed, when it was more than the front page. */
  page: string | null;
}

const PLAIN_NAME = /^[a-z][a-z_-]{0,30}\d{0,2}$/i;
const NAMES_PAGE = new RegExp(`^${PAGE_KEY}=[a-z][a-z_./-]{0,40}$`, "i");
/** Names whose value says which part of the shop a page is in, and nothing about the visitor. */
const SHOP_PART =
  /^(?:app|lang(?:uage)?|locale|country|currency|region|store|shop|site|step|mode|do|cmd|op)$/i;
const SHORT_CODE = /^[\w.-]{1,12}$/;
/** A part of a path that may belong to one visitor, such as the code of their order. */
const ONE_VISITORS = /^(?=\D*\d)(?:\w{16,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
/** Added to an address by an advert or a newsletter. The shop's own page is the same without it. */
const TRACKING = /^(?:utm_[a-z_]+|gclid|gbraid|wbraid|fbclid|msclkid|srsltid|ref)$/i;

/** What was typed, or null when it is not a web address. */
export function settingAsked(typed: unknown): AskedAbout | null {
  const shop = shopOf(typed);
  if (!shop) return null;
  const text = (typed as string).trim();
  const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  // What comes after a question mark can be private, and settings can be about it. So we keep plain
  // names, and a value only where it says which page or which part of the shop this is. A path is kept
  // up to the first part that may belong to one visitor.
  const added = [...url.searchParams].filter(([name]) => !TRACKING.test(name));
  let names = false;
  const kept = added
    .filter(([name]) => PLAIN_NAME.test(name))
    .slice(0, 10)
    .map(([name, value]) => {
      const page = NAMES_PAGE.test(`${name}=${value}`) || wordKind(plainPart(value)) !== null;
      names ||= page;
      return `${name}=${page || (SHOP_PART.test(name) && SHORT_CODE.test(value)) ? value : ""}`;
    });
  const mark = added.length || url.href.split("#")[0]!.endsWith("?") ? "?" : "";
  const parts = url.pathname.split("/");
  const code = parts.findIndex((part) => ONE_VISITORS.test(part));
  const path = code === -1 ? url.pathname : `${parts.slice(0, code).join("/")}/`;
  const page = path + mark + kept.join("&");
  // "/?target=cart" is a page of its own, and "/?lang=fr" is the front page.
  const front = path === "/" && !names;
  return { shop, host: url.hostname, page: front || page.length > LONGEST_PAGE ? null : page };
}

type Visitors = readonly { rules: readonly RobotsRule[] }[];
const barred = (visitors: Visitors, page: string) =>
  visitors.map(({ rules }) => barredBy(rules, page));

/** The page that was typed, without what was added to its address when the answer is the same. */
function plainest(visitors: Visitors, page: string): string {
  const words = pageInQuery(page)?.words;
  const plain = page.split("?")[0]! + (words ? `?${words}` : "");
  return String(barred(visitors, plain)) === String(barred(visitors, page)) ? plain : page;
}

/**
 * Many shops send "/cart" on to "/cart/" or the other way round, and a line can be about one of the
 * two. When the page typed is open and the other is closed, this is the other, with its lines.
 */
function twinOf(
  visitors: Visitors,
  page: string,
): { twin: string; lines: (string | null)[] } | null {
  const path = page.split("?")[0]!;
  // "/cart.php" is a file, so it has no such twin.
  if (/\.\w+\/?$/.test(path) || pageInQuery(page)) return null;
  const twin = path.endsWith("/") ? path.slice(0, -1) : `${path}/`;
  const lines = barred(visitors, twin);
  return lines.some(Boolean) && !barred(visitors, page).some(Boolean) ? { twin, lines } : null;
}

/**
 * Whether a line of the settings is about something we left out of the address that was typed, so that
 * nobody can tell from the rest of it what they ask.
 */
const leftOutMatters = (visitors: Visitors, page: string) =>
  [...page.matchAll(/[?&]([\w-]+=)(?=&|$)/g)].some(([, name]) =>
    visitors.some(({ rules }) =>
      rules.some(({ pattern }) => {
        const at = pattern.indexOf(name!);
        return at !== -1 && /^[^*$&]/.test(pattern.slice(at + name!.length));
      }),
    ),
  );

/** Whether a text can be judged at all: not too long, in the usual form, and one rule to a line. */
export function readable(text: string): boolean {
  if (text.length > LONGEST_FILE || !usableRobots(text)) return false;
  const lines = robotsLines(text);
  const ranTogether = (line: string) => /\S[ \t]+(?:user-agent|disallow|allow)[ \t]*:/i.test(line);
  return lines.length <= MOST_RULES && !lines.some(ranTogether);
}

const nothing = {
  open_page: null,
  twin: null,
  covers: null,
  assistants: [],
  lines: [],
  more_lines: false,
  file: false,
  read_at: null,
  why: null,
} satisfies Partial<BasketSetting>;

type About = Pick<BasketSetting, "shop" | "page" | "checked_at">;

/** Different assistants can be asked different things. This is the narrowest that is true of them all. */
const narrowest = (kinds: ReadonlySet<Covers | null>): Covers =>
  kinds.has("page")
    ? "page"
    : kinds.has("basket") && !kinds.has("checkout")
      ? "basket"
      : kinds.has("checkout") && !kinds.has("basket")
        ? "checkout"
        : "both";

/** The result for a shop whose settings were read. An empty text means the shop has no such file. */
export function settingFrom(
  about: About,
  read: { rules: string; file: boolean; read_at: string },
): BasketSetting {
  const visitors = ASSISTANTS.map(({ name, visitor }) => ({
    name,
    rules: rulesFor(read.rules, visitor),
  }));
  const typed = about.page && !leftOutMatters(visitors, about.page) ? about.page : null;
  const known = typed ? pageKind(typed) : null;
  const page = typed ? plainest(visitors, typed) : null;
  const twin = page ? twinOf(visitors, page) : null;
  // Most shops have one set of rules for everybody, so each set is worked out once.
  const worked = new Map<string, Asked>();
  const each = visitors.map(({ name, rules }) => {
    const key = rules.map((rule) => `${rule.allow} ${rule.pattern}`).join("\n");
    const byName = worked.get(key) ?? askedByName(rules, known);
    worked.set(key, byName);
    return { name, byName, ofPage: page ? askedOfPage(rules, page) : null };
  });
  // The page that was typed settles the answer when an assistant is asked to stay out of it. When it
  // is open, the rest of the way to an order may still be closed: a basket is no use without its
  // checkout, and a page whose name says nothing may be any page. Then the answer goes by the names
  // of the pages, and says beside it that the page typed is open. It also goes by names when more
  // assistants are asked about the basket than about a page that may be anything.
  const shut = each.filter(({ ofPage }) => ofPage?.covers).length;
  const named = each.filter(({ byName }) => byName.covers).length;
  const exact = known ? shut > 0 || !named : shut > 0 && shut >= named;
  const asked = each.flatMap(({ byName, ofPage }) => {
    const one = exact ? ofPage! : byName;
    return one.covers ? [one] : [];
  });
  const unsure = !exact && each.some(({ byName }) => byName.unsure);
  const result = {
    ...about,
    ...nothing,
    page: exact ? page : null,
    file: read.file,
    read_at: read.read_at,
  };
  if (!asked.length && unsure) return { ...result, answer: "not_known", why: "some_parts" };
  const kinds = new Set(asked.map(({ covers }) => covers));
  // Beside a page that is closed, an assistant may be asked to stay out of others. One that is asked
  // to stay out of the whole shop is asked nothing more.
  const beside = each.map(({ byName, ofPage }) =>
    exact && shut && ofPage!.covers !== "shop" ? byName : null,
  );
  const lines = inTurn([
    ...asked.flatMap((one) => one.lines),
    ...beside.flatMap((one) => (one?.covers ? one.lines : [])),
    (twin?.lines ?? []).filter((line) => line !== null),
  ]);
  const covers = kinds.size < 2 ? (asked[0]?.covers ?? null) : narrowest(kinds);
  return {
    ...result,
    open_page: exact || shut ? null : page,
    twin: twin && {
      page: twin.twin,
      assistants: each.flatMap(({ name }, i) => (twin.lines[i] ? [name] : [])),
    },
    answer:
      asked.length === each.length ? "asks_all" : asked.length > 0 ? "asks_some" : "does_not_ask",
    covers,
    assistants: each.map(({ name, byName, ofPage }, i) => ({
      name,
      asked: (exact ? ofPage! : byName).covers !== null || (!exact && byName.unsure ? null : false),
      also: exact
        ? ((beside[i]?.covers ?? null) as Kind | "both" | null)
        : byName.covers === "shop" && covers !== "shop"
          ? "shop"
          : null,
    })),
    lines: lines
      .slice(0, MOST_LINES)
      .map((line) => (line.length > LONGEST_LINE ? `${line.slice(0, LONGEST_LINE)}\u2026` : line)),
    more_lines: lines.length > MOST_LINES,
  };
}

/** The result for settings the reader copied out of their own browser, or null when they are not settings. */
export function settingPasted(
  { shop, host, page }: AskedAbout,
  text: string,
  checked_at = new Date().toISOString(),
): BasketSetting | null {
  if (!text.trim() || !readable(text)) return null;
  const read = { rules: text, file: true, read_at: `https://${host}/robots.txt` };
  return settingFrom({ shop, page, checked_at }, read);
}

export const settingNotRead = (about: About, why: BasketSetting["why"]): BasketSetting => ({
  ...about,
  ...nothing,
  answer: "not_known",
  why,
});

export const settingLeftOut = (about: About): BasketSetting => ({
  ...about,
  ...nothing,
  answer: "left_out",
});
