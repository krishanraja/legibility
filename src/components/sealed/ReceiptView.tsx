import { Button } from "@/components/ui/button";
import type { Receipt } from "@/lib/api/seal.server";
import { CheckSavedFile } from "./CheckSavedFile";
import { Facts } from "./Facts";
import { atTime, saveFile } from "./format";

const code =
  "block overflow-x-auto rounded-md border border-hairline bg-surface p-3 font-mono text-xs";

function factsOf({ says, stamp, sha256 }: Receipt): [string, React.ReactNode][] {
  const page = (
    <a className="underline underline-offset-4" href={says.page} rel="nofollow noopener noreferrer">
      {says.page}
    </a>
  );
  const last: [string, React.ReactNode][] = [
    [
      "Signed by",
      stamp ? `DigiCert’s clock, ${atTime(stamp.at)}` : "Waiting for today’s signature",
    ],
    ["Fingerprint", <span className="font-mono text-xs">{sha256}</span>],
  ];
  if (says.kind === "read") {
    const band = says.price;
    return [
      ["Page", page],
      ["Product", says.title ?? "Not given"],
      [
        "Price",
        band
          ? `${band.low.toFixed(2)}${band.high === band.low ? "" : ` to ${band.high.toFixed(2)}`} ${band.currency}`
          : "Not given",
      ],
      ["Read at", atTime(says.read_at)],
      ...last,
    ];
  }
  return [
    ["Page", page],
    ["Title", says.title || "Not shown"],
    ["Price shown", says.price ?? "Not found"],
    ["Earlier price shown", says.was ?? "Not found"],
    [
      "Sale words",
      says.words.length ? (
        <ul className="space-y-1">
          {says.words.map((words) => (
            <li key={words}>{words}</li>
          ))}
        </ul>
      ) : (
        "None found"
      ),
    ],
    ["Seen at", `${atTime(says.seen_at)}, by that person’s computer`],
    ...last,
  ];
}

export function ReceiptView({ receipt }: { receipt: Receipt }) {
  const { statement, stamp, says } = receipt;
  const signed = stamp?.list ?? statement;
  const signedName = stamp?.list ? "list.txt" : "statement.json";
  return (
    <>
      <h1 className="font-display text-5xl text-balance">
        {stamp ? `Sealed ${atTime(stamp.at)}` : "Kept, and waiting for its signature"}
      </h1>
      <p className="mt-4 text-muted-foreground">
        {says.note}
        {!stamp && " The outside clock signs these once a day. Come back tomorrow for the date."}
      </p>
      <Facts rows={factsOf(receipt)} />
      {says.kind === "page" && <CheckSavedFile statement={statement} />}
      {stamp && (
        <section className="mt-12">
          <h2 className="font-display text-3xl text-balance">Check it without us</h2>
          <p className="mt-3 text-muted-foreground">
            DigiCert signed the fingerprint, so the date does not rest on our word. Take the files
            and one certificate from DigiCert, then run these lines.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => saveFile("statement.json", new Blob([statement]))}
            >
              Save the statement
            </Button>
            {stamp.list && (
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => saveFile("list.txt", new Blob([signed]))}
              >
                Save the signed list
              </Button>
            )}
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() =>
                saveFile(
                  "seal.tsr",
                  new Blob([Uint8Array.from(atob(stamp.reply), (c) => c.charCodeAt(0))]),
                )
              }
            >
              Save the signature
            </Button>
          </div>
          <ol className="mt-6 space-y-5 text-sm">
            <li className="space-y-2">
              <p>
                The statement’s fingerprint is the one above
                {stamp.list ? ", and it is one line of the signed list." : "."}
              </p>
              <code className={code}>sha256sum statement.json</code>
            </li>
            <li className="space-y-2">
              <p>
                DigiCert’s signature fits. The answer is “Verification: OK”. The certificate is at{" "}
                <a
                  className="underline underline-offset-4"
                  href="https://cacerts.digicert.com/DigiCertTrustedRootG4.crt.pem"
                >
                  cacerts.digicert.com
                </a>
                .
              </p>
              <code className={code}>
                openssl ts -verify -in seal.tsr -data {signedName} -CAfile
                DigiCertTrustedRootG4.crt.pem
              </code>
            </li>
          </ol>
        </section>
      )}
    </>
  );
}
