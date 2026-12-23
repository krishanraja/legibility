import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { browserClient } from "@/integrations/supabase/client";
import { destinations, type Destination } from "./destination";
import { signInErrorMessage } from "./sign-in-error";
import { currentTouch } from "@/lib/attribution-client";

function focusMessage(message: HTMLParagraphElement | null) {
  message?.focus();
}

export function AuthModal({
  open,
  onOpenChange,
  initialEmail = "",
  destination = "dashboard",
}: {
  open: boolean;
  initialEmail?: string;
  destination?: Destination;
  onOpenChange: (v: boolean) => void;
}) {
  const next = destinations[destination];
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const editingAgain = useRef(false);
  const opener = useRef<HTMLElement | null>(null);

  function change(next: boolean) {
    if (!next) {
      generation.current++;
      editingAgain.current = false;
      setEmail(initialEmail);
      setSending(false);
      setSent(null);
      setError(null);
    }
    onOpenChange(next);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    const id = ++generation.current;
    const address = email.trim();
    setSending(true);
    setError(null);
    try {
      const touch = currentTouch();
      const supabase = await browserClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: {
          emailRedirectTo: window.location.origin + next.path,
          ...(touch ? { data: { attribution: touch } } : {}),
        },
      });
      if (generation.current !== id) return;
      if (error) setError(signInErrorMessage(error));
      else setSent(address);
    } catch {
      if (generation.current === id) setError(signInErrorMessage({}));
    } finally {
      if (generation.current === id) setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        onOpenAutoFocus={() => {
          opener.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = opener.current;
          if (target?.isConnected && target !== document.body && !target.closest('[role="dialog"]'))
            target.focus();
          else document.querySelector<HTMLElement>("[data-menu-toggle]")?.focus();
        }}
        onFocusCapture={(event) => {
          // The focus trap can wrap without scrolling the next control into view.
          event.target.scrollIntoView({ block: "nearest", inline: "nearest" });
        }}
        className="max-h-[90dvh] w-[calc(100%-24px)] max-w-[420px] grid-cols-[minmax(0,1fr)] overflow-y-auto scroll-py-2 border-hairline bg-surface p-[clamp(16px,5vw,24px)] [overflow-wrap:anywhere]"
      >
        <DialogHeader className="min-w-0 text-left">
          <DialogTitle className="mr-[32px] font-display text-2xl font-normal leading-[1.15] tracking-normal">
            {next.title}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {destination === "starter" || destination === "growth"
              ? "We’ll email you a sign-in link. New accounts start free. You can review the price before opening Stripe."
              : "We’ll email you a sign-in link. If you’re new, signing in creates your free account."}
          </DialogDescription>
        </DialogHeader>
        {sent ? (
          <div
            role="status"
            className="min-w-0 rounded-md border border-hairline bg-background p-[16px] text-sm"
          >
            <p tabIndex={-1} ref={focusMessage} className="font-medium text-foreground">
              Check your inbox.
            </p>
            <p className="mt-1 text-muted-foreground">
              We sent a sign-in link to <span className="font-mono">{sent}</span>.
            </p>
            <button
              type="button"
              className="mt-2 min-h-11 underline"
              onClick={() => {
                editingAgain.current = true;
                setSent(null);
              }}
            >
              Use a different email
            </button>
          </div>
        ) : (
          <form onSubmit={send} className="min-w-0 space-y-3">
            <label htmlFor="signin-email" className="block text-sm">
              Email address
            </label>
            <Input
              id="signin-email"
              ref={(el) => {
                if (el && editingAgain.current) {
                  editingAgain.current = false;
                  el.focus();
                }
              }}
              type="email"
              autoComplete="email"
              readOnly={sending}
              aria-describedby={error ? "sign-in-error" : undefined}
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="min-w-0 bg-background"
            />
            {error && (
              <p
                role="alert"
                tabIndex={-1}
                ref={focusMessage}
                id="sign-in-error"
                className="text-sm text-signal"
              >
                {error}
              </p>
            )}
            <Button
              type="submit"
              disabled={sending || !email}
              className="h-auto min-h-11 w-full whitespace-normal bg-signal px-3 py-2 text-background hover:bg-signal/90"
            >
              {sending ? "Sending…" : "Send magic link"}
            </Button>
            <p className="text-xs text-muted-foreground">
              By continuing you agree to the{" "}
              <a href="/terms" className="underline">
                Terms
              </a>{" "}
              and{" "}
              <a href="/privacy" className="underline">
                Privacy Policy
              </a>
              .
            </p>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
