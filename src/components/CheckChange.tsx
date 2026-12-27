import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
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
      setStatus("Please select the note and copy it.");
    }
  }
  return (
    <details className="disclosure mt-4">
      <summary>
        Note to send to your web team
        <Plus aria-hidden strokeWidth={3} strokeLinecap="square" />
      </summary>
      <textarea
        aria-label="Note to send to your web team"
        readOnly
        ref={field}
        value={text}
        rows={7}
        className="block w-full border-[3px] border-ink bg-background p-3 text-base"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" onClick={copy} className={buttonVariants({ variant: "outline" })}>
          Copy note
        </button>
        <span role="status" className="text-base">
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
        <section aria-label="What has changed" className="band-ink mt-6 p-4 sm:p-6">
          {/* An ink band inside the result: white text, gold for the two readings' names. */}
          <p className="text-base font-[650]">What has changed since your last check</p>
          <h3 className="mt-2">{change}</h3>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {[before, after].map((r, i) => (
              <div key={r.checked_at} className="min-w-0 border-t-[3px] border-background pt-3">
                <p className="font-[750] text-gold">{i ? "Now" : "Before"}</p>
                <time className="text-base" dateTime={r.checked_at}>
                  {new Date(r.checked_at).toISOString().slice(0, 19).replace("T", " ")} UTC
                </time>
                <p className="mt-2 font-bold">{label(r)}</p>
                <p className="mt-1 text-base">{r.detail ?? "No detail recorded"}</p>
                <p className="mt-2 text-base">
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
