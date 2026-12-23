import { validGtin } from "./public-reference";
import { describe, sizesAgree, type Description } from "./product-quantities";

// Even accurate extraction can describe the wrong item for a search.
// Only compare evidence that actually reached the app. Never use a product URL,
// query echo or generated search snippet as proof of the requested identity.
type Item = {
  title: string;
  brand?: string | null;
  category?: string | null;
  attributes?: Record<string, string | number | boolean>;
  model?: string | null;
  gtin?: string | null;
  sku?: string | null;
  mpn?: string | null;
};

const fold = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

// Match complete page-state messages. "404 pieces" and "The Forbidden
// Forest" describe items. A product schema can also wrap an outage page.
const messages = [
  /^(?:(?:the |this )?(?:page|item|product|service)(?: you requested| you were looking for)? )?(?:is |was )?(?:not found|unavailable|not available|no longer available|temporarily unavailable|down for maintenance)$/,
  /^(?:(?:the |this )?(?:page|item|product|file)(?: you requested)? )?(?:isn't available|(?:could not|can't|cannot) be found)$/,
  /^(?:we )?(?:could not|couldn't|cannot|can't) find (?:this |the )?(?:page|item|product)(?: you were looking for)?$/,
  /^(?:bad request|unauthori[sz]ed|forbidden|request timeout|gone|too many requests|internal server error|bad gateway|gateway timeout|error)$/,
  /^(?:access (?:is )?denied|(?:your )?request (?:has been )?blocked|(?:sign in|log in)(?: to continue| to your account)?|(?:authentication|login) required)$/,
  /^(?:just a moment|a moment please|wait|captcha|robot check|are you (?:a robot|human)|verify (?:that )?you are (?:a )?human)$/,
  /^(?:checking your browser(?: before accessing)?|checking if the site connection is secure)$/,
  /^(?:you need to )?enable (?:javascript|cookies|javascript and cookies)(?: to (?:continue|run this app))?$/,
  /^(?:search results|no results(?: found)?|something went wrong|pagina no encontrada|page introuvable|seite nicht gefunden)$/,
];

function pageState(text: string) {
  const clean = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[!?.]+$/, "")
    .replace(/^(?:sorry|oops)[,!.\s]+/, "")
    .replace(/^please /, "");
  // Allow common numeric prefixes without treating every numeric title
  // or a code in the middle of a name as a failure.
  const http = /^(?:(?:http|error)\s*)?[45]\d\d\b[\s-]*/.exec(clean);
  const label = clean.slice(http?.[0].length ?? 0);
  return (http !== null && !label) || messages.some((message) => message.test(label));
}

export function isPageMessage(item: Item): boolean {
  const parts = fold(item.title).split(/\s*(?:[|:\u2013\u2014\u00b7]|\s+-\s+)\s*/);
  const errors = parts.filter(pageState);
  if (!errors.length) return false;
  if (errors.length > 1 || !item.brand) return true;
  // Some books, perfumes and games use a short error phrase as a title.
  // Accept an explicit product description credited to its brand, or a
  // separate description corroborated by an identifier and category.
  if (!/^(?:(?:error\s*)?[45]\d\d|forbidden|just a moment)$/.test(errors[0])) return true;
  const brand = fold(item.brand);
  const other = parts.filter((p) => p !== errors[0] && p !== brand);
  const byline = " by " + brand;
  for (const description of other) {
    if (description.endsWith(byline)) {
      const subject = description.slice(0, -byline.length);
      if (/\p{L}/u.test(subject) && !pageState(subject)) return false;
    }
  }
  if (!item.category || !(item.sku || item.mpn || item.model)) return true;
  const category = words(fold(item.category));
  return !other.some((part) => {
    const terms = words(part);
    return (
      terms.length >= 2 && (parts.includes(brand) || terms.some((term) => category.includes(term)))
    );
  });
}

function words(text: string) {
  const tokens = text.replace(/([a-z])[-\u2010\u2011](?=\d)/g, "$1").match(/[\p{L}\p{N}]+/gu) ?? [];
  return tokens
    .filter((t) => !/^(?:the|by|in|and|with|for|of|a|an|x)$/.test(t))
    .map((t) => {
      if (t === "gray") return "grey";
      if (t === "aluminum") return "aluminium";
      if (/^[a-z]{3,}ies$/.test(t)) return t.slice(0, -3) + "y";
      return /^[a-z]{3,}s$/.test(t) && !/(?:ss|us|is)$/.test(t) ? t.slice(0, -1) : t;
    });
}

const accessory =
  /^(?:replacement|refill|spare|protector|cover|case|strap|charger|adapter|adaptor|cable|compatible|kit|filter|lid|sleeve|accessory|holder|stand|mount|container|dispenser|pot|tray|brush|cap|bag|box)$/;
const colours = /^(?:black|white|red|orange|yellow|green|blue|purple|brown|pink|grey)$/;
const materials = /^(?:steel|aluminium|cotton|glass|ceramic|silk|leather|plastic|wool|polyester)$/;
const variantField = /^(?:colou?r|material|finish|size|capacity|storage|weight|volume|memory)$/;

const optionWords = { colour: colours, material: materials };
function wordOption(key: string) {
  return /^colou?r$/.test(key) ? "colour" : key === "material" ? "material" : null;
}

// Only a contradiction can rule out an item here. A brand may contain a
// colour, and a store may encode its options with arbitrary names or IDs.
function conflictsWithListing(field: keyof typeof optionWords, wanted: string, item: Item) {
  const known = optionWords[field];
  const conflicts = (terms: string[]) =>
    terms.some((t) => known.test(t)) && !terms.includes(wanted);
  const brand = words(fold(item.brand ?? ""));
  if (conflicts(words(fold(item.title)).filter((t) => !brand.includes(t)))) return true;
  return Object.entries(item.attributes ?? {}).some(
    ([name, value]) => wordOption(fold(name)) === field && conflicts(words(fold(String(value)))),
  );
}

// Treat letter sizes as labels. Clothing sizes are not measurements with
// a standard scale, and a store's numeric selector may just be an ID.
function sizeCodes(text: string) {
  return text
    .replace(
      /\b(?:(extra|x{1,4}|[2-4]x)[ -]?)?(small|large)\b/g,
      (_, prefix = "", word) => (prefix === "extra" ? "x" : prefix) + word[0],
    )
    .replace(/\bmedium\b/g, "m")
    .replace(/\b([2-4])x([sl])\b/g, (_, count, end) => "x".repeat(Number(count)) + end)
    .replace(/\s*\/\s*/g, "/");
}

const letter = "(?:x{0,4}[sl]|m)";
const letterSize = new RegExp(`^${letter}$`);
const sizeList = `(${letter}(?:/${letter})*)`;
const namedSize = new RegExp(String.raw`\bsize(?: is)?[\s:=-]+${sizeList}(?=$|[\s,;)·|])`);
const separateSize = new RegExp(String.raw`(?:^|[\s,(])${sizeList}(?=$|[),]|\s+\()`);
// Avoid reading the last label in a range as the only option. Require
// a list boundary after a comma so "Size XL, small logo" still says XL.
const sizeRange = new RegExp(
  String.raw`\b${letter}(?:(?:\s*[-–]\s*|\s+to\s+)${letter}\b|(?:\s*,\s*|\s+(?:and|or)\s+)${letter}(?=$|[),;·|]))`,
);

function conflictsWithSize(wanted: string, item: Item) {
  const conflicts = (label: string, title: boolean) => {
    // Remove measures first. "2 L" and "3 m" are not sizes L and M.
    const text = sizeCodes(describe(fold(label)).name.trim());
    if (sizeRange.test(text)) return false;
    const explicit = namedSize.exec(text);
    const match = explicit ?? separateSize.exec(text);
    if (!match || match[1].split("/").includes(wanted)) return false;
    if (title && !explicit) {
      // "Series S" might be a model. A specific size field is independent.
      return ![item.brand, item.model, item.sku, item.mpn].some(
        (value) => value && sizeCodes(fold(value)).split(" ").includes(match[1]),
      );
    }
    return true;
  };
  if (conflicts(item.title, true)) return true;
  return Object.entries(item.attributes ?? {}).some(
    ([name, value]) => fold(name) === "size" && conflicts(String(value), false),
  );
}

const measuredOption = /^(?:size|capacity|storage|weight|volume|memory|length)$/;

const barcodeOption = /^(?:gtin(?:8|12|13|14)?|ean|upc)$/;
const identifierOption = (key: string) => key === "sku" || key === "model" || key === "mpn";

// The page URL has passed isPublicPage, including its encoding check.
// Decode individual segments, preserving literal plus signs and the slash
// boundaries. Free-form slugs are not evidence of a selected variant.
function segment(value: string) {
  return /%[0-9a-f]{2}/i.test(value) ? decodeURIComponent(value) : value;
}

export function pathOptions(page: URL) {
  const options = new URLSearchParams();
  const parts = page.pathname.split("/");
  for (let i = 1; i + 1 < parts.length; i++) {
    const key = segment(parts[i]).toLowerCase();
    if (
      parts[i + 1] &&
      (identifierOption(key) ||
        barcodeOption.test(key) ||
        measuredOption.test(key) ||
        /^(?:variants?|colou?r|material|finish)$/.test(key))
    ) {
      options.append(key, segment(parts[++i]));
    }
  }
  return options;
}

// An echoed URL and a high page score do not confirm the selected item.
// Test each explicit identifier against its own field, never against the
// URL or a similar title. A shop's opaque variant ID need not be its SKU.
export function supportsOptions(url: string, item: Item): boolean {
  let evidence: Description[] | undefined;
  let selectedSize: string | undefined;
  const choices: Partial<Record<keyof typeof optionWords, string>> = {};
  const page = new URL(url);
  for (const [name, value] of [...pathOptions(page), ...page.searchParams]) {
    const key = name.toLowerCase();
    const field = wordOption(key);
    if (field) {
      const tokens = words(fold(value)).filter((t) => optionWords[field].test(t));
      if (tokens.length !== 1) continue;
      const previous = choices[field];
      if (previous && previous !== tokens[0]) return false;
      if (!previous && conflictsWithListing(field, tokens[0], item)) return false;
      choices[field] = tokens[0];
    } else if (identifierOption(key)) {
      if (item[key] !== value) return false;
    } else if (barcodeOption.test(key)) {
      if (
        !item.gtin ||
        !validGtin(value) ||
        value.padStart(14, "0") !== item.gtin.padStart(14, "0")
      )
        return false;
    } else if (measuredOption.test(key)) {
      // A bare number can be an internal option code. Compare only explicit
      // units, and never select the cheapest or first size from a range.
      const label = fold(value);
      if (key === "size") {
        const code = sizeCodes(label);
        if (letterSize.test(code)) {
          if (selectedSize && selectedSize !== code) return false;
          if (!selectedSize && conflictsWithSize(code, item)) return false;
          selectedSize = code;
          continue;
        }
      }
      const wanted = describe(label);
      if (!wanted.sizes.length) continue;
      if (wanted.sizes.length !== 1 || wanted.counts.length || wanted.name.trim()) return false;
      evidence ??= [
        describe(fold(item.title)),
        ...Object.entries(item.attributes ?? {})
          .filter(([field]) => measuredOption.test(fold(field)))
          .map(([, text]) => describe(fold(String(text)))),
      ];
      const sizes = evidence
        .flatMap((entry) => entry.sizes)
        .filter((size) => size.family === wanted.sizes[0].family);
      if (!sizes.length || !sizes.every((size) => sizesAgree(wanted, { ...wanted, sizes: [size] })))
        return false;
    }
  }
  return true;
}

// A selected option can contradict the same field in a generic listing.
// Only use named variant fields. Arbitrary seller text cannot establish
// a missing brand, product type or model.
function selection(want: Description, terms: string[], found: Description, item: Item) {
  const selected: string[] = [];
  const sizes = found.sizes.slice();
  for (const [field, value] of Object.entries(item.attributes ?? {})) {
    const key = fold(field);
    if (!variantField.test(key)) continue;
    const attr = describe(fold(String(value)));
    const tokens = words(attr.name);
    const fieldName = wordOption(key);
    if (fieldName) {
      const kind = optionWords[fieldName];
      if (terms.some((t) => kind.test(t) && !tokens.includes(t))) return null;
      selected.push(...tokens.filter((t) => kind.test(t)));
    }
    // Quantity in an option may supply a missing measure. Where the
    // listing also states that measure the two must independently match.
    const specified = want.sizes.filter((x) => attr.sizes.some((y) => y.family === x.family));
    if (specified.length && !sizesAgree({ ...want, sizes: specified }, attr)) return null;
    sizes.push(...attr.sizes.filter((x) => !found.sizes.some((y) => y.family === x.family)));
  }
  return sizesAgree(want, { ...found, sizes }) ? selected : null;
}

// Model punctuation varies. Build adjacent codes within a single field so
// a letter from the brand cannot combine with a number from a SKU.
function support(tokens: string[]) {
  const evidence = new Set(tokens);
  for (let i = 1; i < tokens.length; i++) {
    if (/^\d/.test(tokens[i])) evidence.add(tokens[i - 1] + tokens[i]);
  }
  return evidence;
}

// “Model Z700” is a claim about the model field. A matching title or
// part number cannot override a different value in that field.
type Reference = "model" | "mpn" | "sku";
function code(field: Reference, raw: string) {
  if (field !== "model") return raw;
  return fold(raw)
    .replace(/^model(?: (?:no\.?|number))?[ :=#]+/, "")
    .replace(/^([a-z]+)[ \u2010\u2011-](?=\d)/, "$1");
}

function namedCodes(text: string) {
  // Preserve punctuation inside the token, including a terminal +.
  // Allow a short spaced model prefix without consuming "model car 1".
  const pattern =
    /(?<![\p{L}\p{N}_])(model|sku|mpn)(?:\s+(?:no\.?|number))?[\s:=#]+((?:[a-z]{1,2}\s+(?=\d))?[\p{L}\p{N}][\p{L}\p{N}_.+/\p{Pd}]*)/giu;
  return Array.from(text.matchAll(pattern)).flatMap(([phrase, key, token]) => {
    const raw = token.replace(/\.+$/, "");
    const field = key.toLowerCase() as Reference;
    // Treat "model train" as a product type. A plain model name
    // continues through the ordinary word and quantity checks.
    if (field === "model" && !/\d/.test(raw) && !/^[a-z]$/i.test(raw)) return [];
    return [{ phrase, field, value: code(field, raw) }];
  });
}

function references(query: string, terms: string[], title: string[], item: Item) {
  const proven = new Set<string>();
  const labels = namedCodes(item.title);
  for (const { phrase, field, value } of namedCodes(query)) {
    const stated = labels.filter((entry) => entry.field === field);
    const actual = item[field];
    if (actual ? code(field, actual) !== value : !stated.length) return null;
    if (stated.some((entry) => entry.value !== value)) return null;
    // The label may only occur in the question. The corresponding
    // structured field is still evidence for that precise phrase.
    for (const term of words(fold(phrase))) proven.add(term);
  }

  // A marketing name and a manufacturer's code can be unrelated.
  // Compare numbers only inside the same lettered model series.
  const model = code("model", item.model ?? "");
  const series = /^([a-z]+)\d+$/.exec(model);
  if (series) {
    const sameSeries = (t: string) => /^([a-z]+)\d+$/.exec(t)?.[1] === series[1];
    const asked = terms.filter((t) => sameSeries(t) && !proven.has(t));
    if (asked.some((t) => t !== model)) return null;
    if (terms.includes(model) && title.some(sameSeries) && !title.includes(model)) return null;
  }
  return proven;
}

// Distinguish a part sold for a device from a feature of a device.
// “Battery for camera” and “camera with battery” are different products.
function separatePart(terms: string[], title: string) {
  const part = /\b(battery|screen|display|stylus|dock|skin|folio) (?:only\b|for )/.exec(title);
  if (part) return !terms.includes(part[1]);
  if (/\b(?:with|includes|including)\b/.test(title)) return false;
  const end = /\b(battery|dock|stylus|folio|skin)[.!]?$/.exec(title);
  if (!end || terms.includes(end[1])) return false;
  return end[1] !== "skin" || /\b(?:phone|tablet|laptop|console)\b/.test(title);
}

export function supportsName(query: string, item: Item): boolean {
  const want = describe(fold(query)),
    found = describe(fold(item.title));
  const terms = words(want.name);
  if (!terms.some((t) => /\p{L}/u.test(t))) return false;
  const title = words(found.name);
  if (title.some((term) => accessory.test(term) && !terms.includes(term))) return false;
  if (separatePart(terms, found.name.trim())) return false;
  const codes = references(query, terms, title, item);
  if (!codes) return false;
  const attributes = selection(want, terms, found, item);
  if (!attributes) return false;
  const identifiers = [item.model, item.mpn, item.sku].flatMap((id) =>
    id ? [...support(words(fold(id)))] : [],
  );
  const brand = words(fold(item.brand ?? ""));
  const listing = support(title);
  // Do not resolve a different model or an unrelated noun on a brand,
  // amount or shared adjective. The whole request needs positive support.
  const all = new Set([...brand, ...listing, ...identifiers, ...attributes, ...codes]);
  if (!terms.every((term) => all.has(term))) return false;
  const detail = terms.filter((t) => !brand.includes(t));
  // A brand by itself cannot select an arbitrary product from its range.
  // An eponymous product can still be an exact title match.
  if (
    !detail.length &&
    !want.sizes.length &&
    !want.counts.length &&
    terms.join(" ") !== title.join(" ")
  )
    return false;
  // If a sparse branded model query is answered by a different title,
  // require the code in a dedicated identifier before trusting it.
  if (
    detail.length &&
    detail.every((t) => colours.test(t) || /\d/.test(t)) &&
    brand.some((t) => terms.includes(t) && !listing.has(t)) &&
    title.some((t) => !terms.includes(t)) &&
    !detail.some((t) => identifiers.includes(t))
  )
    return false;
  return true;
}
