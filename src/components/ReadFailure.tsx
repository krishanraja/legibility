import { useEffect, useRef, useState } from "react";

export function ReadFailure({
  children,
  retry,
}: {
  children: React.ReactNode;
  retry: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const pending = useRef<(() => void) | null>(null);

  // A promise can settle before the replacement heading is in the DOM.
  // Wait for the commit, either a successful unmount or the re-enabled retry.
  useEffect(() => () => pending.current?.(), []);
  useEffect(() => {
    if (busy) return;
    pending.current?.();
    pending.current = null;
  }, [busy]);

  return (
    <div
      role="alert"
      className="my-4 border-[3px] border-destructive p-4 text-base text-foreground"
    >
      {children}{" "}
      <button
        className="min-h-11 font-semibold underline"
        disabled={busy}
        onClick={async (event) => {
          const button = event.currentTarget;
          const region = button.closest("section, main");
          const page = window.location.href;
          pending.current = () => {
            if (window.location.href !== page || document.activeElement !== document.body) return;
            if (button.isConnected) {
              button.focus();
              return;
            }
            const heading = region?.querySelector<HTMLElement>("h1,h2");
            if (heading) {
              heading.tabIndex = -1;
              heading.focus();
            }
          };
          setBusy(true);
          try {
            await retry();
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Checking…" : "Try again"}
      </button>
    </div>
  );
}
