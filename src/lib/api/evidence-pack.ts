// The pack a person takes to a card dispute or an audit, and the steps to check the hash and the outside clock without asking Legibility.
import { disputeNotes } from "./capture-compare";
import { DISPUTE_LIMITS } from "./capture-facts";
import { parseCapture } from "./capture-statement";
import { fingerprint } from "./seal";

const CLOCK_NAME = "DigiCert";

export type EvidenceRecord = {
  id: string;
  statement: string;
  sha256: string;
  stamp: string;
  stamped_at: string;
};

export const VERIFY_STEPS = [
  "Save the text of the statement field, exactly as it is, as statement.json.",
  "Run sha256sum statement.json. The result must match the hash in this pack.",
  "Decode the stamp field from base64 and save it as stamp.tsr.",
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

export type EvidencePack = ReturnType<typeof evidenceJson>;
