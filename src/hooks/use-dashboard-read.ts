import { useCallback, useEffect, useRef, useState } from "react";

// Only for idempotent reads. Abandon a superseded request, including when
// leaving the account. A slow connection must expose the same retry as an
// explicit failure even if the transport ignores cancellation.
export function useDashboardRead<T>(read: (options: { signal: AbortSignal }) => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const current = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const cancelled = new Promise<null>((resolve) =>
        signal.addEventListener("abort", () => resolve(null), { once: true }),
      );
      const result = await Promise.race([read({ signal }), cancelled]);
      if (current.current === controller) setData(result);
    } catch {
      if (current.current === controller) setData(null);
    } finally {
      clearTimeout(timer);
      if (current.current === controller) {
        current.current = null;
        setLoading(false);
      }
    }
  }, [read]);
  useEffect(() => {
    void reload();
    return () => {
      current.current?.abort();
      current.current = null;
    };
  }, [reload]);
  return { data, loading, reload };
}

/** Tie each response to its requested page. The server can clamp a stale page
 * number after a deletion. Never show rows for the previous selection as current. */
export function useDashboardPage<T>(
  read: (options: { data: { page: number }; signal: AbortSignal }) => Promise<T>,
) {
  const [page, setPage] = useState(0);
  const fetchPage = useCallback(
    async ({ signal }: { signal: AbortSignal }) => ({
      requested: page,
      payload: await read({ data: { page }, signal }),
    }),
    [page, read],
  );
  const { data, loading, reload } = useDashboardRead(fetchPage);
  const changing = !!data && data.requested !== page;
  return {
    data: changing ? null : (data?.payload ?? null),
    loading: loading || changing,
    reload,
    showPage: (next: number) => (next === page ? reload() : setPage(next)),
  };
}
