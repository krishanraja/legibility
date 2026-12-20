import { useEffect, useState } from "react";
import { demoCurl } from "@/config/product";
import { AuthModal } from "@/components/auth/AuthModal";

export function FirstRead({ signedIn }: { signedIn: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const command = demoCurl("${LEGIBILITY_API_KEY:?Set LEGIBILITY_API_KEY first}");

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setFeedback("Command copied.");
    } catch {
      setFeedback("Select the command above and copy it manually.");
    }
  }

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
          ? "and select Create API key."
          : "and open API keys in the dashboard. Select Create API key."}{" "}
        Save the key in your secret manager. You can only see it once.
      </p>
      <AuthModal open={open} onOpenChange={setOpen} />
      <h2 className="font-display text-2xl">Read a barcode</h2>
      <p>
        Set <code>LEGIBILITY_API_KEY</code> in your shell, then run this command in Bash or Zsh. A
        trusted read counts towards your plan.
      </p>
      <pre
        tabIndex={0}
        className="rounded-md border border-hairline bg-surface p-5 font-mono text-sm overflow-x-auto"
      >
        {command}
      </pre>
      <div>
        <button
          type="button"
          disabled={!ready}
          className="min-h-11 rounded-sm bg-signal px-4 text-background"
          onClick={copy}
        >
          Copy command
        </button>
        <span role="status" className="ml-3 text-sm">
          {feedback}
        </span>
      </div>
      <h2 className="font-display text-2xl">Check the result</h2>
      <p>
        Look for the product, confidence and cost_usd fields. A 200 response with
        <code> product: null</code> means the read missed the 0.7 trust threshold. This uses no API
        key quota. Try another barcode or{" "}
        <a href="/docs/errors" className="text-signal underline">
          check the error codes
        </a>
        .
      </p>
    </article>
  );
}
