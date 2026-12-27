import {
  MIXED_GUIDANCE,
  PRODUCT_COPY,
  PRODUCT_FIX,
  hasMarkupIssue,
  hasProductIssue,
} from "./markup-evidence";
import { verdictHeadline, verdictLabel } from "./cohort";
// Transactional email, over the Resend HTTP API.
//
// No SDK. The whole surface used here is one POST with a bearer token, and the repo already
// hand-rolls Stripe signature verification and the MCP JSON-RPC server rather than take a
// dependency for something this size.
//
// What it sends is the verdict the visitor just saw, not a newsletter and not a promise of
// one. Before this existed the capture form said "We will be in touch" and nothing was ever
// sent, which is the kind of claim this product cannot afford to make loosely. The email is
// deliverable with no new capability, because the thing worth sending is the read itself.
import { REASON_COPY, REASON_FIX, type HomepageReason } from "./readability";

export type VerdictEmailInput = {
  host: string;
  readable: boolean;
  reason: HomepageReason | null;
  method: string;
  detail: string;
  checked_at: string;
};

export type RenderedEmail = { subject: string; text: string; html: string };

/** Escape for interpolation into the HTML body. Every field below is attacker-influenced. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Build the email for one verdict.
 *
 * Pure, so the wording is testable without a network. The subject states the finding rather
 * than teasing it: someone scanning an inbox should be able to act without opening this, and
 * a subject line that withholds the answer to make them open it is the register the front
 * page spent its whole copy budget avoiding.
 */
export function renderVerdictEmail(v: VerdictEmailInput, origin: string): RenderedEmail {
  const verdictLine = verdictHeadline(v.readable, v.reason, v.host, v.detail);

  const explanation = v.readable
    ? hasMarkupIssue(v.detail)
      ? MIXED_GUIDANCE
      : "Your homepage has the basic details we look for. We did not check your product pages, prices or stock."
    : hasProductIssue(v.detail)
      ? PRODUCT_COPY
      : (v.reason && REASON_COPY[v.reason]) || "We could not finish the check.";

  const fix = v.readable
    ? null
    : hasProductIssue(v.detail)
      ? PRODUCT_FIX
      : v.reason && REASON_FIX[v.reason];

  const checked = v.checked_at.slice(0, 16).replace("T", " ") + " UTC";

  // Links contain no address, hostname or signature. The same targets are
  // available in plain text, even when a client strips the HTML.
  const guide = fix ? `${origin}/why/${v.reason}` : null;
  const finding = verdictLabel(v.readable, v.reason, v.detail);
  // The exact finding, for whoever the reader passes the email on to.
  const team = `${v.detail} (${v.method}${v.reason ? `, ${v.reason}` : ""})`;
  const scope =
    "We only checked this one page. We cannot say whether an AI assistant will recommend you.";
  const requested = "You asked us to email you this result at legibility.io.";
  const text = [
    verdictLine,
    "",
    explanation,
    ...(fix ? ["", "What to do", fix, `More about this result  ${guide}`] : []),
    "",
    "Your result",
    `  Website            ${v.host}`,
    `  Result             ${finding}`,
    `  Checked            ${checked}`,
    `  For your web team  ${team}`,
    "",
    scope,
    "",
    `Our visits to your site  ${origin}/about/bot`,
    `How the check works  ${origin}/#method`,
    "",
    requested,
    `How we use your email  ${origin}/privacy`,
  ].join("\n");

  // Keep the table meaningful with CSS disabled. Fixed layout and a
  // fallback for older mail clients let long hostnames and codes wrap.
  const wrap = "word-wrap:break-word;word-break:break-word;overflow-wrap:anywhere";
  const link = (url: string, label: string) =>
    `<a href="${escapeHtml(url)}" style="display:inline-block;padding:5px 0;color:#0B0B0B;font-weight:600;text-decoration:underline">${escapeHtml(label)}</a>`;
  const row = (k: string, val: string) =>
    `<tr><th scope="row" style="width:31%;padding:6px 8px 6px 0;color:#0B0B0B;text-align:left;vertical-align:top;font-size:14px;font-weight:700;${wrap}">${escapeHtml(k)}</th><td style="padding:6px 0;color:#0B0B0B;font-size:14px;line-height:1.5;${wrap}">${escapeHtml(val)}</td></tr>`;

  const html = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(verdictLine)}</title></head>
<body style="margin:0;padding:24px 16px;background:#FFFFFF;font:16px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#0B0B0B">
<div style="max-width:560px;margin:0 auto;${wrap}">
<p style="margin:0 0 28px"><img src="${escapeHtml(origin)}/email/legibility-logo-black.png" width="206" height="56" alt="Legibility" style="display:block;border:0;width:206px;height:56px"></p>
<h1 style="font-size:28px;line-height:1.08;font-weight:800;letter-spacing:-.02em;margin:0 0 16px;${wrap}">${escapeHtml(verdictLine)}</h1>
<p style="margin:0 0 16px">${escapeHtml(explanation)}</p>
${fix && guide ? `<p style="margin:0 0 16px"><strong>What to do.</strong> ${escapeHtml(fix)}<br>${link(guide, "More about this result")}</p>` : ""}
<table style="table-layout:fixed;border-collapse:collapse;border-top:3px solid #0B0B0B;border-bottom:3px solid #0B0B0B;margin:24px 0;width:100%">
<caption style="text-align:left;padding-bottom:8px;font-weight:700">Your result</caption>
${row("Website", v.host)}
${row("Result", finding)}
${row("Checked", checked)}
${row("For your web team", team)}
</table>
<p style="color:#595959;font-size:14px;margin:0 0 8px">${scope}</p>
<p style="font-size:14px;margin:0 0 20px">${link(`${origin}/about/bot`, "Our visits to your site")}<br>${link(`${origin}/#method`, "How the check works")}</p>
<p style="color:#595959;font-size:14px;margin:0;border-top:3px solid #0B0B0B;padding-top:16px">${requested}<br>${link(`${origin}/privacy`, "How we use your email")}</p>
</div></body></html>`;

  return { subject: verdictLine, text, html };
}

export type SendResult = { sent: boolean; error?: string };

/**
 * Send one rendered email.
 *
 * Never throws. The caller has already written the record and the waitlist row by the time
 * this runs, and a mail provider having a bad minute is not a reason to tell the visitor
 * their capture failed and make them submit again. The outcome is returned so the caller can
 * report it honestly rather than claim a send that did not happen.
 */
export async function sendEmail(
  to: string,
  rendered: RenderedEmail,
  opts: { apiKey: string; from: string; replyTo?: string; idempotencyKey?: string },
): Promise<SendResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      redirect: "error",
      headers: {
        authorization: `Bearer ${opts.apiKey}`,
        "content-type": "application/json",
        ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: opts.from,
        to: [to],
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { sent: false, error: `resend ${res.status}: ${body.slice(0, 200)}` };
    }
    const receipt = await res.json().catch(() => null);
    if (typeof receipt?.id !== "string" || !receipt.id.trim())
      return { sent: false, error: "missing receipt" };
    return { sent: true };
  } catch (e) {
    return { sent: false, error: e instanceof Error ? e.message : "send failed" };
  }
}
