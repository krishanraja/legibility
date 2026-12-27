import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import type { Receipt } from "@/lib/api/seal.server";
import { CheckSavedFile } from "./CheckSavedFile";
import { Facts } from "./Facts";
import { curly } from "@/lib/curly";
import { atTime, saveFile } from "./format";
import { HeldDate } from "./HeldDate";

function factsOf({ says, stamp, sha256 }: Receipt): [string, React.ReactNode][] {
  const page = (
    <a className="font-semibold underline" href={says.page} rel="nofollow noopener noreferrer">
      {says.page}
    </a>
  );
  const last: [string, React.ReactNode][] = [
    [
      "Signed by",
      stamp ? `DigiCert’s clock, ${atTime(stamp.at)}` : "Waiting for today’s signature",
    ],
    ["Fingerprint", <code className="text-[0.9em]">{sha256}</code>],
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
      <section className="band">
        <div className="wrap">
          <h1 className="max-w-[16em]">
            {stamp ? (
              <>
                Sealed <HeldDate when={atTime(stamp.at)} />
              </>
            ) : (
              "Kept, and waiting for its signature"
            )}
          </h1>
          <p className="lede mt-6 max-w-[38em]">
            {curly(says.note)}
            {!stamp &&
              " The outside clock signs these once a day. Come back tomorrow for the date."}
          </p>
          <Facts rows={factsOf(receipt)} />
        </div>
      </section>
      {says.kind === "page" && <CheckSavedFile statement={statement} />}
      {stamp && (
        <section className="band band-rule">
          <div className="wrap split">
            <div>
              <h2>Check it without us</h2>
              <p className="mt-4 max-w-[38em]">
                DigiCert signed the fingerprint, so the date does not rest on our word. Take the
                files and one certificate from DigiCert, then run these lines.
              </p>
            </div>
            <div>
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="outline"
                  onClick={() => saveFile("statement.json", new Blob([statement]))}
                >
                  Save the statement
                </Button>
                {stamp.list && (
                  <Button
                    variant="outline"
                    onClick={() => saveFile("list.txt", new Blob([signed]))}
                  >
                    Save the signed list
                  </Button>
                )}
                <Button
                  variant="outline"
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
              <ol className="mt-8 space-y-6">
                <li>
                  <p>
                    The statement’s fingerprint is the one above
                    {stamp.list ? ", and it is one line of the signed list." : "."}
                  </p>
                  <pre
                    role="group"
                    aria-label="Command"
                    tabIndex={0}
                    className="code-block mt-3 whitespace-pre-wrap"
                  >
                    <code>sha256sum statement.json</code>
                  </pre>
                </li>
                <li>
                  <p>
                    DigiCert’s signature fits. The answer is “Verification: OK”. The certificate is
                    at{" "}
                    <a href="https://cacerts.digicert.com/DigiCertTrustedRootG4.crt.pem">
                      cacerts.digicert.com
                    </a>
                    .
                  </p>
                  <pre
                    role="group"
                    aria-label="Command"
                    tabIndex={0}
                    className="code-block mt-3 whitespace-pre-wrap"
                  >
                    <code>
                      {/* A flag never breaks after its hyphen when the line wraps. */}
                      {`openssl ts -verify -in seal.tsr -data ${signedName} -CAfile DigiCertTrustedRootG4.crt.pem`
                        .split(" ")
                        .map((part, i) => (
                          <Fragment key={part}>
                            {i > 0 && " "}
                            <span className="inline-block">{part}</span>
                          </Fragment>
                        ))}
                    </code>
                  </pre>
                </li>
              </ol>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
