import { useState } from "react";
import { Input } from "@/components/ui/input";
import { checkSavedPage } from "@/lib/api/saved-page";

/** Compares a file the browser button saved with this receipt, without sending it anywhere. */
export function CheckSavedFile({ statement }: { statement: string }) {
  const [result, setResult] = useState<{ good: boolean; text: string } | null>(null);

  async function check(file: File | undefined) {
    if (!file) return setResult(null);
    const found = await checkSavedPage(await file.text(), statement);
    if (!found)
      return setResult({
        good: false,
        text: "This is not a file the button saved. Choose the .html file from the day you sealed the page.",
      });
    const changed = found.files.filter((part) => !part.ok).map((part) => part.name);
    if (!found.same || changed.length)
      return setResult({
        good: false,
        text: changed.length
          ? `This file does not match the seal. Changed or missing: ${changed.join(", ")}.`
          : "This file belongs to another receipt.",
      });
    setResult({
      good: true,
      text: `This file matches the seal. All ${found.files.length} parts are exactly as they were.`,
    });
  }

  return (
    <section className="mt-12">
      <h2 className="font-display text-3xl text-balance">Check your saved file</h2>
      <p className="mt-3 text-muted-foreground">
        The button kept the picture and the page on your computer. Choose that file here. It stays
        on your computer and is not sent to us.
      </p>
      <label className="mt-5 block text-sm font-medium" htmlFor="saved-file">
        Your saved file
      </label>
      <Input
        id="saved-file"
        type="file"
        accept=".html,text/html"
        className="mt-2 h-auto min-h-11 bg-surface py-2.5"
        onChange={(event) => void check(event.target.files?.[0])}
      />
      <p role="status" className={`mt-3 text-sm ${result?.good ? "text-verified" : "text-signal"}`}>
        {result?.text}
      </p>
    </section>
  );
}
