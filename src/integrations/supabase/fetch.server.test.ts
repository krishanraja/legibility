import { afterEach, expect, it, vi } from "vitest";
import { databaseFetch } from "./fetch.server";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const url = "https://local.example/rest/v1/records";

it("keeps a deadline after headers and honours earlier caller cancellation", async () => {
  for (const via of ["deadline", "request", "options"]) {
    const caller = new AbortController();
    const clock = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(clock.signal);
    const send = vi.fn(async (_input: RequestInfo | URL, init: RequestInit) => {
      expect(init.headers).toEqual({ test: "fixture" });
      return new Response(
        new ReadableStream({
          start(stream) {
            init.signal!.addEventListener("abort", () => stream.error(new Error("cancelled")));
          },
        }),
      );
    });
    vi.stubGlobal("fetch", send);
    const input = via === "request" ? new Request(url, { signal: caller.signal }) : url;
    const response = await databaseFetch(input, {
      headers: { test: "fixture" },
      signal: via === "options" ? caller.signal : undefined,
    });
    const body = response.text();
    (via === "deadline" ? clock : caller).abort();
    await expect(body).rejects.toThrow("cancelled");
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(send).toHaveBeenCalledOnce();
    timeout.mockRestore();
  }
});

it("uses AbortError before the body so PostgREST cannot retry a timed-out operation", async () => {
  const caller = new AbortController();
  vi.stubGlobal("fetch", async () => {
    caller.abort();
    throw new DOMException("Deadline", "TimeoutError");
  });
  await expect(databaseFetch(url, { signal: caller.signal })).rejects.toMatchObject({
    name: "AbortError",
  });
});

it("preserves an ordinary transport failure for the caller", async () => {
  const cause = new Error("offline");
  vi.stubGlobal("fetch", async () => {
    throw cause;
  });
  await expect(databaseFetch(url)).rejects.toBe(cause);
});
