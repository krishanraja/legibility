import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";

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
      <pre role="group" tabIndex={0} ref={block} aria-label={label} className="code-block">
        {text}
      </pre>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={buttonVariants()}
          onClick={copy}
          disabled={state === "initial" || state === "copying"}
        >
          Copy {label}
        </button>
        <span role="status" className="text-base">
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
