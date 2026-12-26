import { JSON_ISSUES, type MarkupIssue } from "./markup-evidence";
import { amount, claimsProduct, mainProducts, productIssue } from "./product-markup";
import { Parser } from "htmlparser2";

// JSON.parse keeps the last value when names repeat. JSON-LD 1.1 requires
// unique keys, including escaped spellings. After parsing, each colon outside
// a string must still have a corresponding object member. Both passes are
// iterative and linear, including for large arrays and deeply nested data.
function uniqueNames(source: string, root: unknown): boolean {
  let quoted = false;
  let remaining = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === '"') quoted = !quoted;
    else if (source[i] === ":" && !quoted) remaining++;
  }
  const pending = [root];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      for (const item of node) pending.push(item);
    } else {
      const entries = Object.values(node);
      remaining -= entries.length;
      for (const item of entries) pending.push(item);
    }
  }
  return remaining === 0;
}

function typeName(value: unknown): boolean {
  return (
    typeof value === "string" && value.length > 0 && !/^@|[\s\p{Cc}\p{Cs}\p{Cf}\uFFFD]/u.test(value)
  );
}

function parsed(source: string): { root: unknown } | null {
  try {
    return { root: JSON.parse(source) };
  } catch {
    return null;
  }
}

// A typed node is evidence of markup only. This check never fetches a remote
// context, evaluates a script or asserts that the values are true.
function blockIssue(source: string, root: unknown): MarkupIssue | null {
  // Use a stack so adversarially deep JSON cannot exhaust the call stack.
  const next = [root];
  while (next.length) {
    const node = next.pop();
    if (!node || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      for (const item of node) next.push(item);
      continue;
    }
    const entry = node as Record<string, unknown>;
    if ("@value" in entry || "@list" in entry || "@set" in entry) continue;
    const type = entry["@type"];
    const types = Array.isArray(type) ? type : [type];
    if (types.length && types.every(typeName))
      return uniqueNames(source, root) ? null : JSON_ISSUES.duplicate;
    next.push(entry["@graph"]);
  }
  return JSON_ISSUES.type;
}

// Embedded SVG and MathML can contain real HTML islands. The surrounding
// document's own script/title elements do not belong to the HTML namespace.
type Context = "html" | "svg" | "math";
const svgHtml = new Set(["desc", "title", "foreignObject"]);
const mathHtml = new Set(["mi", "mo", "mn", "ms", "mtext"]);

function childContext(parent: Context, name: string, attrs: Record<string, string>): Context {
  if (name === "svg" || name === "math") return name;
  if (parent === "svg" && svgHtml.has(name)) return "html";
  if (
    parent === "math" &&
    (mathHtml.has(name) ||
      (name === "annotation-xml" &&
        /^(?:text\/html|application\/xhtml\+xml)$/i.test(attrs.encoding)))
  )
    return "html";
  return parent;
}

const inactive = new Set(["template", "style", "noscript"]);
const fields = /^og:(title|type|url|image|description|site_name|locale|audio|video)$/;
const priceTags = /^(?:product|og):(?:sale_)?price:(amount|currency)$/;

export function initialMarkup(html: string) {
  const contexts: Context[] = ["html"];
  let stopped = false;
  let ignored = 0;
  let script = false;
  let json: string | null = null;
  let title: string | null = null;
  let blocks = 0;
  let typed = 0;
  let issue: MarkupIssue | null = null;
  let challenge = false;
  let brokenProduct = false;
  const products: ReturnType<typeof mainProducts> = [];
  const tag: { amounts: number[]; currency: string | null } = { amounts: [], currency: null };
  const properties = new Set<string>();
  const text: string[] = [];
  const parser = new Parser({
    onopentag(name, attrs) {
      // The byte limit alone cannot bound a parser's open-element stack.
      // Discard the entire partial result when the depth budget runs out.
      if (contexts.length > 1024) {
        stopped = true;
        parser.pause();
        return;
      }
      const parent = contexts[contexts.length - 1];
      contexts.push(childContext(parent, name, attrs));
      if (inactive.has(name)) ignored++;
      if (ignored) return;
      if (name === "script") {
        script = true;
        if (
          parent === "html" &&
          attrs.type?.split(";")[0].trim().toLowerCase() === "application/ld+json"
        ) {
          blocks++;
          if (Object.hasOwn(attrs, "src")) issue ??= JSON_ISSUES.external;
          else json = "";
        }
      }
      if (parent === "html" && name === "title") title = "";
      if (name === "meta" && attrs.content?.trim()) {
        const prop = attrs.property?.trim().toLowerCase();
        if (fields.test(prop)) properties.add(prop);
        const price = priceTags.exec(prop);
        if (price?.[1] === "currency") tag.currency ??= attrs.content.trim();
        else if (price) tag.amounts.push(amount(attrs.content) ?? 0);
      }
      if (attrs.id === "cf-browser-verification" || attrs.id === "px-captcha") challenge = true;
    },
    ontext(chunk) {
      if (ignored) return;
      if (script) {
        if (json !== null) json += chunk;
      } else if (title !== null) title += chunk;
      else text.push(chunk);
    },
    onclosetag(name, implied) {
      contexts.pop();
      if (inactive.has(name)) {
        ignored--;
        return;
      }
      if (ignored) return;
      if (name === "script") {
        if (json !== null) {
          const block = parsed(json);
          const problem = implied
            ? JSON_ISSUES.unclosed
            : block
              ? blockIssue(json, block.root)
              : JSON_ISSUES.invalid;
          if (problem) issue ??= problem;
          else typed++;
          if (block) products.push(...mainProducts(block.root));
          else if (claimsProduct(json)) brokenProduct = true;
        }
        script = false;
        json = null;
      }
      if (name === "title" && title !== null) {
        if (/^\s*(?:just a moment|checking your browser)(?:…|\.{3})?\s*$/i.test(title))
          challenge = true;
        title = null;
      }
    },
  });
  parser.end(html);
  if (stopped) return null;
  return {
    jsonLd: typed,
    blocks,
    issue,
    ogTags: properties.size,
    product: productIssue(products, tag, brokenProduct),
    challenge,
    textLength: text.join(" ").replace(/\s+/g, " ").trim().length,
  };
}
