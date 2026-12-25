import { useLayoutEffect, useRef } from "react";
import { adminButton } from "./controls";

type Page = { page: number; page_size: number; count: number };

export function PageControls({
  name,
  page,
  disabled,
  onChange,
  focusOnLoad,
}: {
  name: string;
  page: Page;
  disabled: boolean;
  onChange: (next: number) => void;
  focusOnLoad: React.MutableRefObject<boolean>;
}) {
  const summary = useRef<HTMLParagraphElement>(null);
  const first = page.page * page.page_size;
  const last = Math.min(page.count, first + page.page_size);
  // On a successful retry, restore the requested range before the generic
  // failure handler can fall back to the page heading.
  useLayoutEffect(() => {
    if (focusOnLoad.current) {
      focusOnLoad.current = false;
      if (document.activeElement === document.body) summary.current?.focus();
    }
  }, [page, focusOnLoad]);
  if (page.count <= page.page_size) return null;
  return (
    <nav aria-label={name} className="flex flex-wrap items-center justify-between gap-2">
      <p ref={summary} tabIndex={-1}>
        Showing {first + 1}
        {last > first + 1 ? ` to ${last}` : ""} of {page.count} {name}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || first === 0}
          onClick={() => onChange(page.page - 1)}
          className={adminButton}
        >
          Previous
        </button>
        <button
          type="button"
          disabled={disabled || last === page.count}
          onClick={() => onChange(page.page + 1)}
          className={adminButton}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
