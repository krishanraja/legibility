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
      title: "Correct or remove a result · Legibility",
      description:
        "Tell us if a result about your website is wrong, or if you want us to remove it.",
      path: "/takedown",
    }),
  }),
  component: Takedown,
});

type Field = "email" | "url" | "reason";
const unconfirmed =
  "We are not sure your request reached us. Please send it again with the same details.";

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
      <p id="request-error" role="alert" className="font-semibold text-destructive">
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
            "These details are different from your earlier request. Please check them and send it again.",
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
      <main id="main-content" data-feedback className="reading wrap band">
        <h1 className="max-w-[16em]">Correct or remove a result</h1>
        <p className="lede mt-6">
          We publish test results about some websites. If one is about yours and it is wrong, or you
          want us to remove it, tell us here. A person reads every request and replies by email. We
          aim to do that within 24 hours.
        </p>
        {receipt ? (
          <div
            className="mt-8 border-[3px] border-ink p-6"
            role="status"
            tabIndex={-1}
            ref={revealFeedback}
          >
            <h2>We have your request</h2>
            <p className="mt-3">
              We’ll review <strong>{receipt.url}</strong> and reply to{" "}
              <strong>{receipt.email}</strong>.
            </p>
          </div>
        ) : (
          <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
            <div className="space-y-2">
              <label className="block font-[650]" htmlFor="takedown-email">
                Your email
              </label>
              <Input {...control("email")} type="email" autoComplete="email" maxLength={254} />
              {fieldError("email")}
            </div>
            <div className="space-y-2">
              <label className="block font-[650]" htmlFor="takedown-url">
                Which website is the result about?
              </label>
              <Input
                {...control("url")}
                autoCapitalize="none"
                inputMode="url"
                spellCheck={false}
                maxLength={2048}
              />
              {fieldError("url")}
            </div>
            <div className="space-y-2">
              <label className="block font-[650]" htmlFor="takedown-reason">
                What should we correct or remove, and why?
              </label>
              <Textarea
                {...control("reason")}
                aria-describedby={
                  error?.field === "reason" ? "reason-hint request-error" : "reason-hint"
                }
                maxLength={4000}
                rows={5}
              />
              {fieldError("reason")}
              <p id="reason-hint" className="small-print text-muted-foreground">
                Please leave out passwords and customer details.
              </p>
            </div>
            <SubmitAction
              busy={busy}
              working="Sending…"
              noScript="This form needs JavaScript. Please turn it on, or email founders@legibility.io. We have not received anything yet."
            >
              Send request
            </SubmitAction>
            {error && !error.field && (
              <p
                role="alert"
                tabIndex={-1}
                ref={revealFeedback}
                id="request-error"
                className="font-semibold text-destructive"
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
