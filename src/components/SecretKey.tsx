import { useCallback, useRef, useState } from "react";
import { revealFeedback } from "@/lib/reveal-feedback";

// Render the secret in one selectable place. A denied clipboard must not
// consume the disclosure or leave a false confirmation.
export function SecretKey({
  value,
  onHide,
  copyLabel = "copy",
}: {
  value: string;
  onHide: () => void;
  copyLabel?: string;
}) {
  const [state, setState] = useState<"ready" | "busy" | "copied" | "blocked">("ready");
  const [moved, setMoved] = useState(false);
  const guide = useCallback((heading: HTMLHeadingElement | null) => {
    if (!heading) return;
    revealFeedback(heading);
    setMoved(document.activeElement !== heading);
  }, []);
  const control = useRef<HTMLElement>(null);
  async function copy() {
    // A native disabled button drops keyboard focus while a permission
    // prompt is open. Keep the button in place and ignore repeat input.
    if (state === "busy") return;
    setState("busy");
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("blocked");
      if (control.current) {
        const range = document.createRange();
        range.selectNodeContents(control.current);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
    }
  }
  return (
    <section
      data-feedback
      className="rounded-md border border-signal bg-surface p-5"
      aria-label="New API key"
    >
      <h2
        ref={guide}
        tabIndex={-1}
        className="font-mono text-xs uppercase tracking-widest text-signal"
      >
        New key, shown once
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code
          ref={control}
          data-key-secret
          className="min-w-[min(100%,13rem)] flex-1 select-all break-all rounded-sm border border-hairline bg-background px-3 py-2 font-mono text-sm"
        >
          {value}
        </code>
        <button
          type="button"
          className="min-h-11 shrink-0 rounded-sm border border-hairline px-3 py-2 font-mono text-xs hover:border-signal"
          aria-disabled={state === "busy"}
          aria-busy={state === "busy"}
          onClick={copy}
        >
          {state === "copied" ? "copied" : copyLabel}
        </button>
      </div>
      {state === "copied" && (
        <p role="status" className="mt-2 text-sm">
          Key copied.
        </p>
      )}
      {state === "blocked" && (
        <p role="alert" className="mt-2 text-sm text-signal">
          Copy was blocked. Select the key above and copy it manually.
        </p>
      )}
      <p className="mt-3 text-sm text-muted-foreground">
        Store this key safely. If you lose it, revoke it and create a new one.
      </p>
      <button type="button" className="min-h-11 text-sm underline" onClick={onHide}>
        I’ve saved it. Hide key
      </button>
      <p role="status" className="sr-only">
        {moved ? "New key ready. It is shown once." : ""}
      </p>
    </section>
  );
}
