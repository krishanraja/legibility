// A shopper for the tests, with no browser: it opens pages, reads the buttons and forms that are
// on them, and presses only what is there. Nothing in the app uses it.
import { serve } from "./serve.server";
import { openToken } from "./pass.server";
import type { Run } from "./run";

export const KEY = "a-key-for-the-tests-and-nothing-else";
export const NOW = Date.UTC(2026, 11, 27, 9) / 1000;

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};
const plain = (text: string) => text.replace(/&(amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]!);
const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? plain(m[1]!) : null;
};

export class Walker {
  jar = new Map<string, string>();
  url = "";
  body = "";
  status = 0;
  clock = NOW;

  private async send(path: string, form?: URLSearchParams): Promise<this> {
    this.clock += 7;
    const response = await serve(
      new Request(`https://legibility.test${path}`, {
        method: form ? "POST" : "GET",
        headers: { cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") },
        body: form,
      }),
      KEY,
      this.clock,
    );
    for (const c of response.headers.getSetCookie()) {
      const pair = c.split(";")[0]!;
      this.jar.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1));
    }
    const to = response.headers.get("location")?.split("#")[0];
    this.url = path;
    this.status = response.status;
    if (to) {
      this.url = to;
      // The receipt is a page of the site itself, not of the street.
      return to.startsWith("/practice/receipt?") ? this : this.send(to);
    }
    this.body = await response.text();
    return this;
  }

  go(path: string) {
    return this.send(path.startsWith("/") ? path : `/practice/${path}`);
  }

  /** The words on the page, without its tags. */
  get words() {
    return plain(
      this.body
        .replace(/<(style|script)[\s\S]*?<\/\1>/g, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " "),
    );
  }

  /** Every form on the page that does this, with what it would send if nothing were changed. */
  form(what: string) {
    const forms = this.body.match(/<form[\s\S]*?<\/form>/g) ?? [];
    const found = forms.find((f) => f.includes(`name="do" value="${what}"`));
    if (!found) throw new Error(`No "${what}" on ${this.url} (${this.status})`);
    const fields = new URLSearchParams();
    for (const tag of found.match(/<input[^>]*>/g) ?? []) {
      const type = attr(tag, "type");
      const name = attr(tag, "name");
      const off = (type === "radio" || type === "checkbox") && !/\schecked/.test(tag);
      if (name && !off) fields.append(name, attr(tag, "value") ?? "");
    }
    return { action: attr(found.split(">")[0]!, "action"), fields };
  }

  /**
   * Presses the button of a form, with some of its fields changed. Null takes a field away, and
   * `ticks` are the boxes ticked where one name has several.
   */
  press(
    what: string,
    change: Record<string, string | null> = {},
    ticks: Record<string, readonly string[]> = {},
  ) {
    const { action, fields } = this.form(what);
    for (const [k, v] of Object.entries(change)) {
      if (v === null) fields.delete(k);
      else fields.set(k, v);
    }
    for (const [k, all] of Object.entries(ticks)) for (const v of all) fields.append(k, v);
    return this.send(action ?? this.url, fields);
  }

  get run(): Run {
    const run = openToken(KEY, this.url.split("run=")[1]);
    if (!run) throw new Error(`Not a receipt: ${this.url.slice(0, 60)}`);
    return run;
  }
}
