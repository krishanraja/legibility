import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { useRef, useState } from "react";
import { retryNotice } from "@/lib/api/rate-limit";
import { revealFeedback } from "@/lib/reveal-feedback";
import { takedown, takedownErrors, takedownReceipt } from "@/lib/api/takedown";
import { Input } from "@/components/ui/input";
import { SubmitAction } from "@/components/SubmitAction";
import { Textarea } from "@/components/ui/textarea";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/takedown")({
  head: () => ({
    meta: pageMeta({
      title: "Takedown · Legibility",
      description: "Request a review of a published homepage finding or cached product data.",
      path: "/takedown",
    }),
  }),
  component: Takedown,
});

type Field = "email" | "url" | "reason";
const unconfirmed = "We could not confirm your request. Try again with the same details.";

function Takedown() {
  const [receipt, setReceipt] = useState<{ email: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: Field; message: string } | null>(null);
  const attempt = useRef<{ key: string; id: string } | null>(null);

  function control(name: Field) {
    return {
      id: `takedown-${name}`,
      required: true,
      readOnly: busy,
      "aria-invalid": error?.field === name || undefined,
      "aria-describedby": error?.field === name ? "request-error" : undefined,
      onChange: () => setError(null),
    };
  }

  function fieldError(name: Field) {
    if (error?.field !== name) return null;
    return (
      <p id="request-error" role="alert" className="text-sm text-signal">
        {error.message}
      </p>
    );
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    // Keep early typing and autofill. The controls have IDs but no names
    // so a native GET can never place the request details in a URL.
    const value = (field: Field) => {
      const input = e.currentTarget.elements.namedItem(`takedown-${field}`);
      return input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement
        ? input.value
        : "";
    };
    const validated = takedown.safeParse({
      email: value("email"),
      url: value("url"),
      reason: value("reason"),
    });
    if (!validated.success) {
      const field = validated.error.issues[0].path[0] as Field;
      setError({ field, message: takedownErrors[field] });
      const input = document.getElementById(`takedown-${field}`);
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: "center" });
      return;
    }
    setBusy(true);
    try {
      const { email, url, reason } = validated.data;
      const key = JSON.stringify([email, url, reason]);
      if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      const request_id = attempt.current.id;
      const response = await fetch("/api/takedown", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, url, reason, request_id }),
        signal: AbortSignal.timeout(14000),
      });
      const cooldown = retryNotice(response);
      if (cooldown) {
        setError({ message: cooldown });
      } else if (response.status === 409) {
        setError({
          message:
            "These details do not match the earlier request. Check the address and try again.",
        });
        attempt.current = null;
      } else if (response.status === 200 && takedownReceipt(await response.json(), request_id)) {
        setReceipt({ email, url });
      } else setError({ message: unconfirmed });
    } catch {
      setError({ message: unconfirmed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" data-feedback className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="font-display text-5xl">Takedown request</h1>
        <p className="mt-4 text-muted-foreground">
          Ask us to review a published homepage finding or cached product data. We aim to respond
          within 24 hours. Sending this form does not remove the page.
        </p>
        {receipt ? (
          <div
            className="mt-8 rounded-md border border-hairline bg-surface p-6"
            role="status"
            tabIndex={-1}
            ref={revealFeedback}
          >
            <h2 className="font-display text-2xl">Request received</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              We’ll review <strong>{receipt.url}</strong> and reply to{" "}
              <strong>{receipt.email}</strong>.
            </p>
          </div>
        ) : (
          <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="takedown-email">
                Your email
              </label>
              <Input
                {...control("email")}
                type="email"
                autoComplete="email"
                maxLength={254}
                className="min-h-11 bg-surface"
              />
              {fieldError("email")}
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="takedown-url">
                Public page or domain
              </label>
              <Input
                {...control("url")}
                autoCapitalize="none"
                inputMode="url"
                spellCheck={false}
                maxLength={2048}
                className="min-h-11 bg-surface"
              />
              {fieldError("url")}
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="takedown-reason">
                What should we remove and why?
              </label>
              <Textarea
                {...control("reason")}
                aria-describedby={
                  error?.field === "reason" ? "reason-hint request-error" : "reason-hint"
                }
                maxLength={4000}
                className="bg-surface"
                rows={5}
              />
              {fieldError("reason")}
              <p id="reason-hint" className="text-sm text-muted-foreground">
                Please leave out passwords, private links and customer details.
              </p>
            </div>
            <SubmitAction
              busy={busy}
              working="Filing…"
              noScript="Enable JavaScript to file a request or contact founders@legibility.io. No request has been sent."
            >
              File request
            </SubmitAction>
            {error && !error.field && (
              <p
                role="alert"
                tabIndex={-1}
                ref={revealFeedback}
                id="request-error"
                className="text-sm text-signal"
              >
                {error.message}
              </p>
            )}
          </form>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
