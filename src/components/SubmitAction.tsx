import { useHydrated } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

// A server-rendered form can be filled in before its submit handler exists.
// Keep its native submit button disabled until React can handle Enter too.
export function SubmitAction({
  busy,
  working,
  children,
  noScript,
}: {
  busy: boolean;
  working: string;
  children: string;
  noScript: string;
}) {
  const ready = useHydrated();
  const status = !ready ? "Loading…" : busy ? working : null;
  return (
    <>
      <Button
        type="submit"
        disabled={!ready || busy}
        className="min-h-11 h-auto whitespace-normal bg-signal text-background hover:opacity-90"
      >
        <span className="grid place-items-center" data-starting={!ready || undefined}>
          <span className={status ? "invisible col-start-1 row-start-1" : undefined}>
            {children}
          </span>
          {status && <span className="col-start-1 row-start-1">{status}</span>}
        </span>
      </Button>
      <noscript className="block basis-full text-sm">{noScript}</noscript>
    </>
  );
}
