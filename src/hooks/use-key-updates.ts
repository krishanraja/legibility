import { useCallback, useEffect, useRef } from "react";

// Keep a generation for in-flight disclosures as well as the displayed key.
// A revocation in another tab can arrive before the issuing response does.
// No secrets, identifiers or user information are sent through the channel.
type Source = "tab" | "hide" | "restore";
export function useKeyUpdates(onChange: (source: Source) => void, enabled = true) {
  const channel = useRef<BroadcastChannel | null>(null);
  const revision = useRef(0);
  const handler = useRef(onChange);
  useEffect(() => {
    handler.current = onChange;
  }, [onChange]);
  useEffect(() => {
    if (!enabled) return;
    const invalidate = (source: Source) => {
      revision.current++;
      handler.current(source);
    };
    const changed = () => invalidate("tab");
    const hide = () => invalidate("hide");
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) invalidate("restore");
    };
    const events =
      typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("legibility-keys");
    channel.current = events;
    events?.addEventListener("message", changed);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      channel.current = null;
      events?.close();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, [enabled]);

  return useCallback(() => {
    const start = revision.current;
    return {
      superseded: () => start !== revision.current,
      notify: () => channel.current?.postMessage("changed"),
    };
  }, []);
}
