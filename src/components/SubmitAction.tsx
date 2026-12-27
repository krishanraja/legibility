import { useHydrated } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

// A server-rendered form can be filled in before its submit handler exists.
// Keep its native submit button disabled until React can handle Enter too.
export function SubmitAction({
  busy,
  working,
  children,
  noScript,
  className = "",
}: {
  busy: boolean;
  working: string;
  children: string;
  noScript: string;
  className?: string;
}) {
  const ready = useHydrated();
  const status = !ready ? "Loading…" : busy ? working : null;
  return (
    <>
      <Button
        type="submit"
        disabled={!ready || busy}
        variant="gold"
        className={`h-auto whitespace-normal ${className}`}
      >
        <span className="grid place-items-center" data-starting={!ready || undefined}>
          <span className={status ? "invisible col-start-1 row-start-1" : undefined}>
            {children}
          </span>
          {status && <span className="col-start-1 row-start-1">{status}</span>}
        </span>
      </Button>
      <noscript className="block basis-full text-base">{noScript}</noscript>
    </>
  );
}
