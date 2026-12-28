import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  settingAsked,
  settingFrom,
  settingLeftOut,
  settingNotRead,
  type BasketSetting,
} from "@/lib/api/basket-setting";
import { SettingSheet, type Checking } from "./SettingSheet";

// Every shop here is made up. No real shop's name or result belongs in this repository.
const asked = settingAsked("www.shop.example")!;
const about = { shop: "shop.example", page: null, checked_at: "2026-12-28T09:05:00.000Z" };
const of = (rules: string) =>
  settingFrom(about, { rules, file: true, read_at: "https://www.shop.example/robots.txt" });
const draw = (checking: Checking) => {
  const html = renderToStaticMarkup(<SettingSheet checking={checking} onPaste={() => true} />);
  return { html, text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
};
const result = (setting: BasketSetting, pasted?: boolean) =>
  draw({ kind: "setting", setting, asked, pasted });

describe("the result of a check, as the page draws it", () => {
  it("says what it found, what to do about it, where it is and what we did", () => {
    const { html, text } = result(of("User-agent: *\nDisallow: /basket\nDisallow: /checkout"));
    const order = [
      "ask AI assistants to stay out of its basket or checkout.",
      "If this is your shop",
      "If you chose it on purpose, you do not need to do anything.",
      "See a message you can send to your web team",
      "Where we found this",
      "These lines are in this shop\u2019s file.",
      "See the whole file",
      "We can also check your exact basket page.",
      "We did not keep this result.",
    ].map((words) => text.indexOf(words));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain('href="https://www.shop.example/robots.txt"');
    expect(html).toContain("<li><code>Disallow: /basket</code></li>");
    expect(html).not.toContain("<textarea");
  });

  it("writes about one line as one line", () => {
    const { text } = result(of("User-agent: *\nDisallow: /basket"));
    expect(text).toContain(
      "This line is in this shop\u2019s file. A web team will know what it means.",
    );
  });

  it("points a shop with nothing to change at what else to check", () => {
    const { html, text } = result(of("User-agent: *\nDisallow: /account"));
    expect(text).toContain("We found nothing to change in this setting.");
    expect(html).toContain('href="#own-shop"');
    expect(text).not.toContain("Where we found this");
    expect(text).not.toContain("web team");
  });

  it("gives the shop's owner another way when the shop turns us away", () => {
    const { html, text } = result(settingNotRead(about, "refused"));
    expect(text).toContain("You can still get a result");
    expect(html).toContain('href="https://www.shop.example/robots.txt"');
    expect(html).toContain('<label for="settings-text">');
    expect(text).toContain("does not send it to us");
    expect(text).not.toContain("If this is your shop");
  });

  it("asks for no file from an address with no website, or a shop that asked to be left out", () => {
    for (const setting of [settingNotRead(about, "no_site"), settingLeftOut(about)]) {
      const { html, text } = result(setting);
      expect(html).not.toContain("<textarea");
      expect(text).not.toMatch(/If this is your shop|Where we found this|We checked on/);
    }
  });

  it("says when the reader pasted the settings", () => {
    const { text } = result(of("User-agent: *\nDisallow: /cart"), true);
    expect(text).toContain("You pasted these settings on 28 December 2026.");
    expect(text).not.toContain("We checked on");
  });
});

it("says that a check is at work, and says plainly when one did not run", () => {
  const working = draw({ kind: "checking", shop: "shop.example" });
  expect(working.html).toContain('aria-busy="true"');
  expect(working.text).toContain("We are reading this shop\u2019s settings.");
  const failed = draw({ kind: "failed", shop: "shop.example", message: "Please try again." });
  expect(failed.html).toContain('aria-busy="false"');
  expect(failed.text).toContain("The check did not run. Please try again.");
});
