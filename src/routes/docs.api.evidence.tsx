import { createFileRoute } from "@tanstack/react-router";
import { API_BASE } from "@/config/product";
import { TOPIC_WORDS, MATCH_WORDS } from "@/content/evidence-words";
import { pageMeta } from "@/lib/seo";
import { Command } from "@/components/docs/Command";

export const Route = createFileRoute("/docs/api/evidence")({
  head: () => ({
    meta: pageMeta({
      title: "Evidence API · Legibility",
      description:
        "Check a shop page and read the signed evidence pack with two free calls: dispute_check and evidence. No key needed.",
      path: "/docs/api/evidence",
    }),
  }),
  component: EvidenceDocs,
});

const MATCHES = [
  ["same", "Both views say the same thing."],
  ["different", "The two views disagree."],
  ["page_only", "A person could read it, and the data did not give it."],
  ["data_only", "The data gives it, and we did not find it in the page’s words."],
  ["neither", "Neither view showed it."],
  ["unclear", "Both views say something that we cannot compare safely. Read both."],
] as const;

function EvidenceDocs() {
  return (
    <article className="space-y-6">
      <h1 className="max-w-[16em]">Evidence</h1>
      <p className="text-lg text-muted-foreground">
        Two calls make and read a dated record of one shop page. Both are free and need no key. The
        same calls are on the MCP server as <code>dispute_check</code> and <code>get_evidence</code>
        .
      </p>

      <h2>Check a page</h2>
      <p>
        Send one public product, returns or delivery page. We read robots.txt first and stop if it
        asks machines to stay out. Leave out private links and sign-in details, because the record
        is kept for good and anyone with its link can open it.
      </p>
      <Command
        text={`curl -sS ${API_BASE}/dispute_check \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://shop.example/lamp"}'`}
      />
      <p>
        <code>disputes</code> has one row for each topic:{" "}
        {Object.values(TOPIC_WORDS)
          .map((word) => word.toLowerCase())
          .join(", ")}
        . Each row gives what a person could read (<code>seen</code>), what an agent could take (
        <code>agent</code>) and how they compare (<code>match</code>).
      </p>
      <ul className="space-y-2">
        {MATCHES.map(([match, words]) => (
          <li key={match}>
            <code>{match}</code> ({MATCH_WORDS[match]}): {words}
          </li>
        ))}
      </ul>
      <p>
        <code>snapshot</code> holds the id, link, fingerprint and signed time of the kept record. If
        the outside clock or our store does not answer, <code>snapshot</code> is null,{" "}
        <code>seal_error</code> says why, and you still get the comparison.
      </p>

      <h2>Read a pack</h2>
      <p>Use the id from the snapshot. The pack does not change once it is made.</p>
      <Command text={`curl -sS ${API_BASE}/evidence/YOUR_EVIDENCE_ID`} />
      <p>
        <code>statement</code> is the exact text that was fingerprinted, <code>sha256</code> is its
        fingerprint, and <code>stamp</code> is the signed reply from DigiCert in base64.{" "}
        <code>verify</code> lists the commands that check both without us.
      </p>

      <h2>When there is no record</h2>
      <ul className="space-y-2">
        <li>
          <code>422</code>: the address is not public, the site answered with an error page, or we
          could not read the page. <code>message</code> gives the reason, including a refusal in
          robots.txt.
        </li>
        <li>
          <code>404</code>: no evidence pack has that id.
        </li>
        <li>
          <code>429</code>: too many checks from one IP address. See{" "}
          <a href="/docs/rate-limits" className="underline">
            rate limits
          </a>
          .
        </li>
      </ul>

      <h2>What it does not prove</h2>
      <p>
        A pack says what the page and its data showed when we read them. It does not prove that a
        buyer agreed to those terms, and it does not decide a dispute. We do not run the page’s
        scripts, so words added later by a script are not in the record.
      </p>
    </article>
  );
}
