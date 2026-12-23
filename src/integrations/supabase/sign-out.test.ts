import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finishSignOut, rememberSignOut, signOutKey, signOutState, sessionFetch } from "./sign-out";

const local = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => local.set(key, value),
      removeItem: (key: string) => local.delete(key),
    },
  });
  vi.stubGlobal("navigator", {});
});

afterEach(() => {
  rememberSignOut(null);
  local.clear();
  vi.unstubAllGlobals();
});

describe("sign-out across reloads and tabs", () => {
  it("persists just the state before starting the request and clears it only after confirmation", async () => {
    const revoke = vi.fn(async () => {
      expect(Array.from(local)).toEqual([[signOutKey, "pending"]]);
    });
    rememberSignOut("pending");
    expect(await finishSignOut(revoke)).toBeNull();
    expect(local.size).toBe(0);
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("leaves a cancelled page request pending for a replacement tab", async () => {
    const page = new AbortController();
    rememberSignOut("pending");
    const interrupted = vi.fn(async () => {
      setTimeout(() => page.abort(), 0);
      throw new TypeError("page gone");
    });
    await finishSignOut(interrupted, page.signal);
    expect(signOutState()).toBe("pending");
    const replacement = vi.fn();
    expect(await finishSignOut(replacement)).toBeNull();
    expect(replacement).toHaveBeenCalledOnce();
  });

  it("keeps the account hidden after a refusal without repeatedly attempting the request", async () => {
    rememberSignOut("pending");
    const revoke = vi.fn(async () => {}).mockRejectedValueOnce(new Error("uncertain result"));
    expect(await finishSignOut(revoke)).toBe("retry");
    expect(await finishSignOut(revoke)).toBe("retry");
    expect(revoke).toHaveBeenCalledOnce();
    rememberSignOut("pending");
    expect(await finishSignOut(revoke)).toBeNull();
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it.each([null, "retry"] as const)(
    "checks again under the tab lock after the other tab recorded %s",
    async (state) => {
      rememberSignOut("pending");
      const request = vi.fn(async (_: string, run: () => Promise<void>) => {
        rememberSignOut(state);
        await run();
      });
      vi.stubGlobal("navigator", { locks: { request } });
      const revoke = vi.fn();
      expect(await finishSignOut(revoke)).toBe(state);
      expect(request).toHaveBeenCalledOnce();
      expect(revoke).not.toHaveBeenCalled();
    },
  );

  it("can still sign out of an in-memory session with storage blocked", async () => {
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("denied");
      },
    });
    rememberSignOut("pending");
    expect(signOutState()).toBe("pending");
    const revoke = vi.fn();
    expect(await finishSignOut(revoke)).toBeNull();
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("can sign out if the page has no permission to acquire a browser lock", async () => {
    const blocked = vi.fn().mockRejectedValue(new DOMException("denied", "SecurityError"));
    vi.stubGlobal("navigator", { locks: { request: blocked } });
    const revoke = vi.fn();
    rememberSignOut("pending");
    expect(await finishSignOut(revoke)).toBeNull();
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("retains an explicit retry if the browser stops permitting marker updates", async () => {
    rememberSignOut("pending");
    window.localStorage.setItem = () => {
      throw new Error("quota");
    };
    const revoke = vi.fn().mockRejectedValue(new TypeError("offline"));
    expect(await finishSignOut(revoke)).toBe("retry");
    expect(await finishSignOut(revoke)).toBe("retry");
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("does not trust a corrupt marker or start a revocation on its own", async () => {
    local.set(signOutKey, "other");
    const revoke = vi.fn();
    expect(await finishSignOut(revoke)).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
  });
});

describe("browser sign-out request", () => {
  it("lets the SDK logout outlive a navigation with a deadline", async () => {
    const call = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response());
    vi.stubGlobal("fetch", call);
    const url = "https://project.example.test/auth/v1/logout?scope=global";
    await sessionFetch(url, { method: "POST", headers: { "test-only": "present" } });
    expect(call).toHaveBeenCalledWith(url, {
      method: "POST",
      headers: { "test-only": "present" },
      keepalive: true,
      signal: expect.any(AbortSignal),
    });
  });

  it("preserves cancellation and leaves ordinary requests alone", async () => {
    const call = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response());
    vi.stubGlobal("fetch", call);
    const url = "https://project.example.test/auth/v1/user";
    const options = { method: "GET", signal: new AbortController().signal };
    await sessionFetch(url, options);
    expect(call.mock.calls[0]).toEqual([url, options]);
    const abort = new AbortController();
    const request = new Request("https://project.example.test/auth/v1/logout", {
      method: "POST",
      signal: abort.signal,
    });
    await sessionFetch(request);
    abort.abort();
    expect(call.mock.calls[1][1]?.signal?.aborted).toBe(true);
  });
});
