import { afterEach, describe, expect, it, vi } from "vitest";
import { escapeHtml, renderVerdictEmail, sendEmail, type VerdictEmailInput } from "./email";
import { HOMEPAGE_REASONS, REASON_COPY, REASON_FIX } from "./readability";

/**
 * The email is the first thing this product has ever actually sent. Before it, the capture
 * form said "We will be in touch" with no provider wired and nothing to send, which is the
 * kind of unbacked claim a page arguing for honest measurement cannot make.
 *
 * So what is tested is that it says the same thing the result card said, that hostile input
 * cannot break out of the markup, and that a provider failure is reported rather than thrown
 * at a visitor whose capture already succeeded.
 */

const ORIGIN = "https://legibility.io";

const UNREADABLE: VerdictEmailInput = {
  host: "example.com",
  readable: false,
  reason: "js_shell",
  method: "none",
  detail: "40000B of HTML, only 120B of readable text",
  checked_at: "2026-09-23T12:00:00.000Z",
};

const READABLE: VerdictEmailInput = {
  host: "example.com",
  readable: true,
  reason: null,
  method: "jsonld",
  detail: "2 JSON-LD blocks",
  checked_at: "2026-09-23T12:00:00.000Z",
};

describe("escapeHtml", () => {
  it("escapes every character that could break out of an attribute or a text node", () => {
    expect(escapeHtml(`<script>"'&`)).toBe("&lt;script&gt;&quot;&#39;&amp;");
  });

  it("escapes the ampersand first, so an escape is not double-escaped", () => {
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
  });
});

describe("renderVerdictEmail", () => {
  it("states the finding in the subject rather than withholding it", () => {
    expect(renderVerdictEmail(UNREADABLE, ORIGIN).subject).toBe(
      "We found almost no text on example.com.",
    );
    expect(renderVerdictEmail(READABLE, ORIGIN).subject).toBe(
      "example.com gives basic details to AI assistants and search engines.",
    );
  });

  it("carries the same gloss the result card showed", () => {
    const { text, html } = renderVerdictEmail(UNREADABLE, ORIGIN);
    expect(text).toContain(REASON_COPY.js_shell);
    expect(html).toContain(escapeHtml(REASON_COPY.js_shell));
  });

  it.each(HOMEPAGE_REASONS)("links directly to the %s guide in both versions", (reason) => {
    const { html, text } = renderVerdictEmail({ ...UNREADABLE, reason }, ORIGIN);
    const guide = `${ORIGIN}/why/${reason}`;
    expect(html).toContain(`href="${guide}"`);
    expect(text).toContain(guide);
    expect(html).not.toContain(`${guide}?`);
    expect(text).not.toContain(`${guide}?`);
    expect(text).toContain(REASON_FIX[reason]);
  });

  it("identifies the document and each fact even without the email client", () => {
    const { html, subject } = renderVerdictEmail(READABLE, ORIGIN);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain(`<title>${escapeHtml(subject)}</title>`);
    expect(html).toContain('name="viewport"');
    expect(html.match(/<th scope="row"/g)).toHaveLength(4);
    expect(html).toContain("overflow-wrap:anywhere");
    expect(html).toContain("table-layout:fixed");
  });

  it("tells an unreadable site what would change it", () => {
    const { text } = renderVerdictEmail(UNREADABLE, ORIGIN);
    expect(text).toContain(REASON_FIX.js_shell);
  });

  it("does not invent a problem for a readable site", () => {
    const { text } = renderVerdictEmail(READABLE, ORIGIN);
    expect(text).toContain("We did not check your product pages, prices or stock.");
    expect(text).not.toContain("What to do");
    expect(text).not.toContain("/why/");
    expect(renderVerdictEmail(READABLE, ORIGIN).html).not.toContain("/why/");
  });

  it("falls back honestly when an unreadable verdict carries no reason", () => {
    // The route rejects this shape and the table forbids it, so it cannot arrive here in
    // practice. It still must not render a blank paragraph if it ever does.
    const odd = { ...UNREADABLE, reason: null };
    const { text } = renderVerdictEmail(odd, ORIGIN);
    expect(text).toContain("We could not finish the check.");
    expect(text).not.toContain("/why/");
  });

  it("reports the verdict, method, evidence and time in both bodies", () => {
    const { text, html } = renderVerdictEmail(UNREADABLE, ORIGIN);
    for (const body of [text, html]) {
      expect(body).toContain("example.com");
      expect(body).toContain("js_shell");
      expect(body).toContain("2026-09-23 12:00 UTC");
    }
    expect(text).toContain(UNREADABLE.detail);
    expect(html).toContain(escapeHtml(UNREADABLE.detail));
  });

  it("names the observed markup rather than as a reason when the page reads", () => {
    expect(renderVerdictEmail(READABLE, ORIGIN).text).toContain("Result             Details found");
  });

  it("points at the bot page and the method section", () => {
    const { text, html } = renderVerdictEmail(UNREADABLE, ORIGIN);
    expect(text).toContain(`${ORIGIN}/about/bot`);
    expect(html).toContain(`${ORIGIN}/about/bot`);
    expect(html).toContain(`${ORIGIN}/#method`);
  });

  it("escapes a hostile host and evidence string in the HTML body", () => {
    const hostile: VerdictEmailInput = {
      ...UNREADABLE,
      host: "<img src=x onerror=alert(1)>",
      detail: '"><script>alert(1)</script>',
    };
    const { html } = renderVerdictEmail(hostile, ORIGIN);
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;img src=x");
  });

  it("says why the address is receiving it", () => {
    const { text, html } = renderVerdictEmail(UNREADABLE, ORIGIN);
    expect(text).toContain("You asked us to email you this result");
    expect(html).toContain("You asked us to email you this result");
    for (const body of [html, text]) {
      expect(body).not.toContain("the only email");
      expect(body).toContain(`${ORIGIN}/privacy`);
    }
  });
});

describe("sendEmail", () => {
  const rendered = { subject: "s", text: "t", html: "<p>h</p>" };
  const opts = { apiKey: "re_test", from: "Legibility <hello@legibility.io>" };

  afterEach(() => vi.unstubAllGlobals());

  it("posts the rendered email to Resend with the bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: "accepted" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendEmail("a@b.com", rendered, opts)).resolves.toEqual({ sent: true });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.authorization).toBe("Bearer re_test");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ from: opts.from, to: ["a@b.com"], subject: "s" });
    expect(body.reply_to).toBeUndefined();
  });

  it("includes reply_to only when one is given", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: "accepted" }));
    vi.stubGlobal("fetch", fetchMock);
    await sendEmail("a@b.com", rendered, { ...opts, replyTo: "hello@legibility.io" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).reply_to).toBe("hello@legibility.io");
  });

  it("requires a provider receipt even on HTTP success and sends one stable idempotency key", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("no body"))
      .mockResolvedValueOnce(Response.json({ id: " " }));
    vi.stubGlobal("fetch", fetchMock);
    for (let n = 0; n < 2; n++) {
      const result = await sendEmail("a@b.com", rendered, {
        ...opts,
        idempotencyKey: "check/stable",
      });
      expect(result).toEqual({ sent: false, error: "missing receipt" });
      expect(fetchMock.mock.calls[n][1].headers["Idempotency-Key"]).toBe("check/stable");
    }
  });

  it("reports a provider rejection instead of throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("domain not verified", { status: 403 })),
    );
    const result = await sendEmail("a@b.com", rendered, opts);
    expect(result.sent).toBe(false);
    expect(result.error).toContain("resend 403");
    expect(result.error).toContain("domain not verified");
  });

  it("reports a rejection whose body cannot be read", async () => {
    const res = new Response(null, { status: 500 });
    Object.defineProperty(res, "text", { value: () => Promise.reject(new Error("no body")) });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res));
    const result = await sendEmail("a@b.com", rendered, opts);
    expect(result).toEqual({ sent: false, error: "resend 500: " });
  });

  it("reports a network failure instead of throwing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("econnreset")));
    await expect(sendEmail("a@b.com", rendered, opts)).resolves.toEqual({
      sent: false,
      error: "econnreset",
    });
  });

  it("reports a non-Error rejection", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("nope"));
    await expect(sendEmail("a@b.com", rendered, opts)).resolves.toEqual({
      sent: false,
      error: "send failed",
    });
  });
});

it.each(["timeout", "error"] as const)(
  "keeps a %s inconclusive across delivery formats",
  (reason) => {
    const email = renderVerdictEmail({ ...UNREADABLE, reason }, ORIGIN);
    for (const part of [email.subject, email.text, email.html]) {
      expect(part).toContain("We could not finish the check of example.com.");
      expect(part).not.toContain("does not give basic details");
    }
  },
);
