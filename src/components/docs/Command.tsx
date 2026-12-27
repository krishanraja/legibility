import { Fragment, useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";

export function Command({
  text,
  label = "command",
  wraps = false,
}: {
  text: string;
  label?: string;
  /** For words with an address in them: on a small phone it may break after a slash. */
  wraps?: boolean;
}) {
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
      <pre role="group" tabIndex={0} ref={block} aria-label={label} className="code-block command">
        {wraps
          ? text.split(/(?<=\/)(?=\w)/).map((part, i) => (
              <Fragment key={i}>
                {i > 0 && <wbr />}
                {part}
              </Fragment>
            ))
          : text}
      </pre>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={buttonVariants({
            // Ready a moment after the page is: it does not flash grey on every load.
            className:
              state === "initial"
                ? "[@media(scripting:enabled)]:disabled:border-ink [@media(scripting:enabled)]:disabled:bg-ink [@media(scripting:enabled)]:disabled:text-background"
                : undefined,
          })}
          onClick={copy}
          disabled={state === "initial" || state === "copying"}
        >
          Copy {label}
        </button>
        <span role="status" className="text-base">
          {state === "done"
            ? label === "command"
              ? "Command copied."
              : label === "these words"
                ? "Copied."
                : "Example copied."
            : state === "manual"
              ? "Copy was blocked. Select the text above and copy it manually."
              : null}
        </span>
      </div>
    </div>
  );
}
