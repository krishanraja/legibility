// The pack a person takes to a card dispute or an audit. HTML for a reader, JSON for a machine,
// and the steps to check the hash and the outside clock without asking Legibility.
import { DISPUTE_LIMITS, disputeNotes } from "./capture-facts";
import { parseCapture, type CaptureStatement } from "./capture-statement";
const CLOCK_NAME = "DigiCert";
import { fingerprint } from "./seal";

export type EvidenceRecord = {
  id: string;
  statement: string;
  sha256: string;
  stamp: string;
  stamped_at: string;
};

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const show = (value: string | null) => (value ? escape(value) : "none shown");

export const VERIFY_STEPS = [
  "Save statement.json from this pack.",
  "Run sha256sum statement.json. The result must match the hash in this pack.",
  "Save stamp.tsr from the stamp field, decoded from base64.",
  "Run openssl ts -verify -in stamp.tsr -data statement.json -CAfile DigiCertTrustedRootG4.crt.pem.",
  "Get that certificate from DigiCert, not from us: https://cacerts.digicert.com/DigiCertTrustedRootG4.crt.pem",
  "The clock answers Verification: OK when the statement existed at that time and has not changed.",
];

export function evidenceJson(record: EvidenceRecord) {
  const said = parseCapture(record.statement);
  if (fingerprint(record.statement) !== record.sha256)
    throw new Error("The statement does not match its hash.");
  return {
    id: record.id,
    page: said.page,
    shop: said.shop,
    page_kind: said.page_kind,
    read_at: said.read_at,
    stamped_at: record.stamped_at,
    sha256: record.sha256,
    page_sha256: said.page_sha256,
    stamp: record.stamp,
    clock: CLOCK_NAME,
    seen: said.seen,
    agent: said.agent,
    robots: said.robots,
    worker: said.worker,
    disputes: disputeNotes(said.seen, said.agent),
    verify: VERIFY_STEPS,
    limits: DISPUTE_LIMITS,
    statement: record.statement,
  };
}

export function evidenceHtml(record: EvidenceRecord): string {
  const pack = evidenceJson(record);
  const rows = pack.disputes
    .map(
      (note) =>
        `<tr><th>${escape(note.topic)}</th><td>${show(note.seen)}</td><td>${show(note.agent)}</td><td>${note.same ? "same" : "different or missing"}</td></tr>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Evidence pack ${escape(pack.id)}</title>
</head>
<body>
<h1>What this shop page showed</h1>
<p>Page: ${escape(pack.page)}</p>
<p>Read at ${escape(pack.read_at)}. Signed by ${escape(pack.clock)} at ${escape(pack.stamped_at)}.</p>
<p>Hash of the sealed statement: <code>${escape(pack.sha256)}</code></p>
<p>Hash of the page we received: <code>${escape(pack.page_sha256)}</code></p>
<h2>For a card dispute</h2>
<p>Use the price row for a price dispute, the item row for an item that was not as described, and the terms row for return, shipping or checkout terms. This pack does not prove that a buyer agreed to those terms.</p>
<table>
<thead><tr><th>Topic</th><th>What a person could see</th><th>What an agent could take</th><th>Match</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<h2>robots.txt</h2>
<p>${escape(pack.robots.detail)}</p>
<h2>How to check this without us</h2>
<ol>${VERIFY_STEPS.map((step) => `<li>${escape(step)}</li>`).join("")}</ol>
<h2>Limits</h2>
<p>${escape(pack.limits)}</p>
</body>
</html>`;
}

export function statementOf(record: EvidenceRecord): CaptureStatement {
  return parseCapture(record.statement);
}
