import { useEffect, useState } from "react";
import { demoCurl } from "@/config/product";
import { AuthModal } from "@/components/auth/AuthModal";
import { Command } from "./Command";

export function FirstRead({ signedIn }: { signedIn: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [open, setOpen] = useState(false);
  return (
    <article className="space-y-6">
      <h1 className="font-display text-5xl">Quickstart</h1>
      <h2 className="font-display text-2xl">Get an API key</h2>
      <p>
        {signedIn ? (
          <a href="/dashboard/keys" className="text-signal underline">
            Open API keys
          </a>
        ) : (
          <button
            type="button"
            disabled={!ready}
            className="text-signal underline"
            onClick={() => setOpen(true)}
          >
            Sign in
          </button>
        )}{" "}
        {signedIn
          ? "and select Create API key if you need one."
          : "to open API keys. Select Create API key."}{" "}
        Save the key in your secret manager. You can only see it once.
      </p>
      <AuthModal destination="keys" open={open} onOpenChange={setOpen} />
      <h2 className="font-display text-2xl">Read a barcode</h2>
      <p>
        In an interactive Bash or Zsh terminal, type <code>read -rs LEGIBILITY_API_KEY</code> and
        press Enter. Paste your key at the blank prompt and press Enter again. It stays hidden. Run
        the command below in that same terminal. Each trusted read counts towards your plan,
        including a cache hit.
      </p>
      <Command text={demoCurl()} />
      <h2 className="font-display text-2xl">Check the result</h2>
      <ul className="list-disc pl-5 space-y-3">
        <li>
          Check <code>product.gtin</code> against the barcode. A <code>200</code> with{" "}
          <code>product: null</code> uses no trusted reads. Try a different barcode or a public
          product page.
        </li>
        <li>
          Check <code>as_of</code> and <code>confidence</code>. A score of 0.7 or more meets the
          billing threshold when a product is returned. Confirm any price with the seller.
        </li>
        <li>
          Save <code>request_id</code> to identify this read. <code>cost_usd</code> is Legibility’s
          processing cost. Your plan determines your bill.
        </li>
      </ul>
      <p>
        Run <code>unset LEGIBILITY_API_KEY</code> when you finish. For retries, send an{" "}
        <code>Idempotency-Key</code> with the first call. See the{" "}
        <a href="/docs/errors" className="text-signal underline">
          retry guide and error codes
        </a>{" "}
        or inspect a{" "}
        <a href="/docs/api/read-product" className="text-signal underline">
          complete example response
        </a>
        .
      </p>
    </article>
  );
}
