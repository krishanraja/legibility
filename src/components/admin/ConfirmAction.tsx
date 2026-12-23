import { useRef } from "react";
import { adminButton } from "./PageControls";

const focusCancel = (button: HTMLButtonElement | null) => button?.focus();

// Default focus on the safe choice. Leave the original button in place to
// restore context after Cancel or Escape, including for keyboard users.
export function ConfirmAction({
  label,
  target,
  confirm,
  children,
  open,
  busy,
  disabled,
  toggle,
  onConfirm,
}: {
  label: string;
  target: string;
  confirm: string;
  children: React.ReactNode;
  open: boolean;
  busy: boolean;
  disabled: boolean;
  toggle: (visible: boolean) => void;
  onConfirm: () => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  function cancel() {
    toggle(false);
    requestAnimationFrame(() => opener.current?.focus());
  }
  return (
    <>
      <button
        ref={opener}
        type="button"
        disabled={busy || disabled}
        aria-expanded={open}
        aria-label={`${label} ${target}`}
        className={adminButton}
        onClick={() => (open ? cancel() : toggle(true))}
      >
        {label}
      </button>
      {open && (
        <fieldset
          className="min-w-0 basis-full text-sm"
          onKeyDown={(e) => {
            if (e.key === "Escape" && !busy) cancel();
          }}
        >
          <legend className="mb-2">{children}</legend>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={adminButton}
              ref={focusCancel}
              disabled={busy}
              onClick={cancel}
            >
              Cancel
            </button>
            <button type="button" className={adminButton} disabled={busy} onClick={onConfirm}>
              {busy ? "Saving…" : confirm}
            </button>
          </div>
        </fieldset>
      )}
    </>
  );
}
