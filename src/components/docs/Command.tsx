import { useEffect, useRef, useState } from "react";

export function Command({ text, label = "command" }: { text: string; label?: string }) {
  const block = useRef<HTMLPreElement>(null);
  const [state, setState] = useState<"initial" | "ready" | "copying" | "done" | "manual">(
    "initial",
  );
  useEffect(() => setState("ready"), [text]);
  async function copy() {
    setState("copying");
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      const current = block.current;
      if (current) {
        current.focus();
        const selection = window.getSelection();
        selection?.selectAllChildren(current);
      }
      setState("manual");
    }
  }
  return (
    <div>
      <pre
        role="group"
        tabIndex={0}
        ref={block}
        aria-label={label}
        className="rounded-md border border-hairline bg-surface p-5 font-mono text-sm overflow-x-auto"
      >
        {text}
      </pre>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="min-h-11 rounded-sm bg-signal px-4 text-background"
          onClick={copy}
          disabled={state === "initial" || state === "copying"}
        >
          Copy {label}
        </button>
        <span role="status" className="text-sm">
          {state === "done"
            ? label === "command"
              ? "Command copied."
              : "Example copied."
            : state === "manual"
              ? "Copy was blocked. Select the text above and copy it manually."
              : null}
        </span>
      </div>
    </div>
  );
}
