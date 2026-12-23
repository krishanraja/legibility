import { useRef, useState } from "react";

import { ReadFailure } from "@/components/ReadFailure";
import { useDashboardPage } from "@/hooks/use-dashboard-read";
import { INTERNAL_CLASSES, type InternalClass } from "@/lib/api/internal-accounts";
import type { InternalKey } from "@/lib/api/internal-report";
import {
  addInternalAccount,
  getInternalList,
  removeInternalAccount,
  setInternalKey,
} from "@/lib/api/internal.functions";
import { ConfirmAction } from "./ConfirmAction";
import { adminButton, adminField, PageControls } from "./PageControls";

type Decision = () => ReturnType<typeof addInternalAccount>;
type Save = (decide: Decision, success: string, adding?: boolean) => Promise<void>;
const options = INTERNAL_CLASSES.map((c) => (
  <option key={c} value={c}>
    {c}
  </option>
));

// Membership is chosen by the operator at run time. The weekly count can
// change even after a lost response. Re-read membership and totals together.
export function InternalList({ onChange }: { onChange: () => Promise<void> }) {
  const { data, loading, reload, showPage } = useDashboardPage(getInternalList);
  const [identifier, setIdentifier] = useState("");
  const [cls, setCls] = useState<InternalClass>("krish");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const focusPage = useRef(false);
  const result = useRef<HTMLParagraphElement | null>(null);
  const lock = busy || !!removing;

  const save: Save = async (decide, success, adding = false) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const reply = await decide();
      if (reply.ok) {
        if (adding) setIdentifier("");
        setNotice({ ok: true, text: reply.changed ? success : "Already up to date." });
      } else setNotice({ ok: false, text: reply.message });
    } catch {
      setNotice({
        ok: false,
        text: "We could not confirm the change. Check the list and the weekly count before trying again.",
      });
    } finally {
      setRemoving(null);
      await Promise.all([adding ? showPage(0) : reload(), onChange()]);
      setBusy(false);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) result.current?.focus();
      });
    }
  };

  if (loading) return <p role="status">Loading internal list…</p>;
  if (!data) return <ReadFailure retry={reload}>We could not load the internal list.</ReadFailure>;
  if (!data.admin) return <p role="alert">This list is available to admins only.</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Internal accounts and all their keys are excluded from the external weekly count, including
        past weeks. Adding an account already listed here updates its class.
      </p>
      <form
        className="flex flex-wrap items-end gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (!lock)
            void save(
              () => addInternalAccount({ data: { identifier: identifier.trim(), class: cls } }),
              "Internal account saved.",
              true,
            );
        }}
      >
        <label className="min-w-0 flex-1 basis-60">
          Account ID or sign-in address
          <input
            type="text"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className={adminField}
            value={identifier}
            readOnly={lock}
            required
            maxLength={320}
            onChange={(e) => {
              setNotice(null);
              setIdentifier(e.target.value);
            }}
          />
        </label>
        <label className="min-w-0 max-w-full">
          Class
          <select
            disabled={lock}
            className={adminField}
            value={cls}
            onChange={(e) => setCls(e.target.value as InternalClass)}
          >
            {options}
          </select>
        </label>
        <button type="submit" disabled={lock || !identifier.trim()} className={adminButton}>
          Add
        </button>
      </form>
      {notice && (
        <p
          ref={result}
          tabIndex={-1}
          role={notice.ok ? "status" : "alert"}
          className={`text-sm ${notice.ok ? "" : "text-destructive"}`}
        >
          {notice.text}
        </p>
      )}
      <PageControls
        name="internal accounts"
        page={data}
        disabled={lock}
        focusOnLoad={focusPage}
        onChange={(next) => {
          setNotice(null);
          focusPage.current = true;
          void showPage(next);
        }}
      />
      {data.count === 0 ? (
        <p className="rounded-md border border-dashed border-hairline bg-surface p-6 text-center font-mono text-xs text-muted-foreground">
          No internal accounts yet.
        </p>
      ) : (
        <ul className="divide-y divide-hairline border-y border-hairline">
          {data.accounts.map((a) => {
            const name = a.label ?? a.account_id;
            const selected = removing === a.account_id;
            return (
              <li key={a.account_id} data-internal className="py-4 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-mono text-sm">{name}</span>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">
                      {a.class} · added {new Date(a.added_at).toISOString().slice(0, 10)} UTC
                    </p>
                  </div>
                  <ConfirmAction
                    label="Remove"
                    target={name}
                    confirm="Confirm removal"
                    open={selected}
                    busy={busy}
                    disabled={!!removing && !selected}
                    toggle={(open) => {
                      setNotice(null);
                      setRemoving(open ? a.account_id : null);
                    }}
                    onConfirm={() =>
                      void save(
                        () =>
                          removeInternalAccount({
                            data: {
                              accountId: a.account_id,
                              expectedClass: a.class,
                              addedAt: a.added_at,
                            },
                          }),
                        "Account removed from the internal list.",
                      )
                    }
                  >
                    Remove {name} from the internal list? This clears its key labels. Eligible reads
                    can count in current and past weeks.
                  </ConfirmAction>
                </div>
                {a.keys.length > 0 && (
                  <ul className="mt-3 space-y-3 text-sm text-muted-foreground">
                    {a.keys.map((k) => (
                      <KeyRow key={k.key_id + ":" + k.class} item={k} disabled={lock} save={save} />
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function KeyRow({ item, disabled, save }: { item: InternalKey; disabled: boolean; save: Save }) {
  const [value, setValue] = useState(item.class ?? "");
  const masked = `${item.prefix}...${item.last_four}`;
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-xs text-foreground">
        {masked}
        {item.revoked ? " · revoked" : ""}
      </span>
      <label className="min-w-0 max-w-full">
        Key class<span className="sr-only"> for {masked}</span>
        {value !== (item.class ?? "") && <span> · saved as {item.class ?? "account class"}</span>}
        <select
          className={adminField}
          disabled={disabled}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        >
          <option value="">Use account class</option>
          {options}
        </select>
      </label>
      {value !== (item.class ?? "") && (
        <button
          type="button"
          className={adminButton}
          disabled={disabled}
          aria-label={`Save class for ${masked}`}
          onClick={() =>
            void save(
              () =>
                setInternalKey({
                  data: {
                    keyId: item.key_id,
                    class: value ? (value as InternalClass) : null,
                    expectedClass: item.class,
                  },
                }),
              "Key class saved.",
            )
          }
        >
          Save class
        </button>
      )}
    </li>
  );
}
