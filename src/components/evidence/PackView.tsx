import { Comparison } from "@/components/evidence/Comparison";
import { Facts } from "@/components/sealed/Facts";
import { atTime, saveFile } from "@/components/sealed/format";
import { Button } from "@/components/ui/button";
import type { EvidencePack } from "@/lib/api/evidence-pack";

const CERTIFICATE = "https://cacerts.digicert.com/DigiCertTrustedRootG4.crt.pem";

function Command({ children }: { children: string }) {
  return (
    <pre
      role="group"
      aria-label="Command"
      tabIndex={0}
      className="code-block mt-3 whitespace-pre-wrap"
    >
      <code>{children}</code>
    </pre>
  );
}

/** One evidence pack, for the person who has to put it in front of a bank or an auditor. */
export function PackView({ pack, sample = false }: { pack: EvidencePack; sample?: boolean }) {
  return (
    <>
      <section className="band band-ink">
        <div className="wrap">
          <h1 className="max-w-[16em]">
            {sample ? "A sample evidence pack" : "What this shop page showed"}
          </h1>
          <p className="lede mt-6 max-w-[38em]">
            {sample
              ? "This pack is made up and shop.example is not a real shop. A real pack has the same parts, filled in from one reading of one page, and signed by an outside clock."
              : `Legibility read this page at ${atTime(pack.read_at)}. ${pack.clock}, an outside clock, signed the record at ${atTime(pack.stamped_at)}.`}
          </p>
          <p className="mt-4 max-w-[38em] break-words">{pack.page}</p>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2 className="max-w-[16em]">The page and its data, side by side</h2>
          <div className="mt-6">
            <Comparison notes={pack.disputes} />
          </div>
          <h3 className="mt-10">Which row to use in a card dispute</h3>
          <ul className="mt-4 max-w-[40em] list-disc space-y-2 pl-5">
            <li>The buyer says the price was different: use the price row.</li>
            <li>The buyer says the item was not as described: use the item and stock rows.</li>
            <li>The buyer says the terms were hidden: use the returns and delivery rows.</li>
          </ul>
          <p className="mt-6 max-w-[40em]">{pack.limits}</p>
        </div>
      </section>

      <section className="band band-rule">
        <div className="wrap">
          <h2 className="max-w-[16em]">The record itself</h2>
          <Facts
            rows={[
              ["Page", pack.page],
              ["Read at", atTime(pack.read_at)],
              [
                "Signed at",
                sample
                  ? "A real pack shows the outside clock’s time here"
                  : `${atTime(pack.stamped_at)}, by ${pack.clock}`,
              ],
              ["The shop’s rules for robots", pack.robots.detail],
              ["Fingerprint of the record", <code key="record">{pack.sha256}</code>],
              ["Fingerprint of the page", <code key="page">{pack.page_sha256}</code>],
            ]}
          />
        </div>
      </section>

      <section className="band band-rule">
        <div className="wrap split">
          <div>
            <h2>Check it without us</h2>
            <p className="mt-4 max-w-[38em]">
              {pack.clock} signed the fingerprint, so the date does not rest on our word. Save the
              two files, take one certificate from {pack.clock}, and run these two commands.
            </p>
          </div>
          <div>
            <div className="flex flex-wrap gap-3 print:hidden">
              <Button
                variant="outline"
                onClick={() => saveFile("statement.json", new Blob([pack.statement]))}
              >
                Save the record
              </Button>
              {!sample && (
                <>
                  <Button
                    variant="outline"
                    onClick={() =>
                      saveFile(
                        "stamp.tsr",
                        new Blob([Uint8Array.from(atob(pack.stamp), (c) => c.charCodeAt(0))]),
                      )
                    }
                  >
                    Save the signature
                  </Button>
                  <Button variant="outline" onClick={() => window.print()}>
                    Print or save as PDF
                  </Button>
                </>
              )}
            </div>
            <ol className="mt-8 space-y-6">
              <li>
                <p>The answer to this command is the fingerprint of the record, shown above.</p>
                <Command>sha256sum statement.json</Command>
              </li>
              <li>
                <p>
                  The answer to this one is “Verification: OK”. The certificate is at{" "}
                  <a className="underline" href={CERTIFICATE}>
                    cacerts.digicert.com
                  </a>
                  .
                  {sample && " The sample has no signature, so only the first command works on it."}
                </p>
                <Command>
                  openssl ts -verify -in stamp.tsr -data statement.json -CAfile
                  DigiCertTrustedRootG4.crt.pem
                </Command>
              </li>
            </ol>
            {!sample && (
              <p className="mt-8 print:hidden">
                <a className="underline" href={`/api/evidence/${pack.id}`}>
                  Open the same pack as JSON, for software
                </a>
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
