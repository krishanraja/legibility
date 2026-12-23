import { useRef, useState } from "react";
import { compareChecks, developerNote, label, type Reading } from "./check-change";

function Note({ text }: { text: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Note copied.");
    } catch {
      field.current?.focus();
      field.current?.select();
      setStatus("Select and copy the note manually.");
    }
  }
  return (
    <details className="mt-3 border-t border-hairline">
      <summary className="cursor-pointer py-3 font-medium text-signal">Developer note</summary>
      <textarea
        aria-label="Developer note"
        readOnly
        ref={field}
        value={text}
        rows={7}
        className="block w-full rounded-sm border border-hairline bg-background p-3 text-base"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={copy}
          className="min-h-11 rounded-sm bg-signal px-4 py-2 font-medium text-background"
        >
          Copy note
        </button>
        <span role="status" className="text-sm">
          {status}
        </span>
      </div>
    </details>
  );
}
export function CheckChange({ before, after }: { before?: Reading; after: Reading }) {
  const change = compareChecks(before, after);
  const note = developerNote(after, before);
  return (
    <>
      {change && before && (
        <section
          aria-label="Check the change"
          className="mt-5 rounded-md bg-[#102a30] p-4 text-[#fffaf2] sm:p-5"
        >
          <p className="font-mono text-xs uppercase tracking-widest text-[#ffbb8d]">
            Check the change
          </p>
          <h3 className="mt-2 font-display text-2xl">{change}</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {[before, after].map((r, i) => (
              <div key={r.checked_at} className="min-w-0 border-t border-white/30 pt-3">
                <p className="font-mono text-xs text-[#ffbb8d]">{i ? "Latest" : "Before"}</p>
                <time className="text-xs text-[#d7e7e6]" dateTime={r.checked_at}>
                  {new Date(r.checked_at).toISOString().slice(0, 19).replace("T", " ")} UTC
                </time>
                <p className="mt-2 font-semibold">{label(r)}</p>
                <p className="mt-1 text-sm">{r.detail ?? "No detail recorded"}</p>
                <p className="mt-2 font-mono text-xs text-[#d7e7e6]">
                  {r.method} · {r.http_status ? "HTTP " + r.http_status : "No status recorded"}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
      <Note key={note} text={note} />
    </>
  );
}
