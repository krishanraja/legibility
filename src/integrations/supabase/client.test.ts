import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, getSession } = vi.hoisted(() => {
  const getSession = vi.fn(async () => ({ data: { session: null }, error: null }));
  return { getSession, createClient: vi.fn(() => ({ auth: { getSession } })) };
});
vi.mock("@supabase/supabase-js", () => ({ createClient }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv("VITE_SUPABASE_URL", "https://project.example.test");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "local-test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function visit(suffix = "", stored: string | null = null) {
  const read = vi.fn((_key: string) => stored);
  vi.stubGlobal("window", {
    location: { href: "https://site.example/" + suffix },
    localStorage: { getItem: read },
  });
  return read;
}

describe("anonymous pages and signed-in requests", () => {
  it("does not start a browser client during SSR or ordinary public server calls", async () => {
    const { mayHaveSession, supabase } = await import("./client");
    expect(mayHaveSession()).toBe(false);
    const read = visit("#pricing");
    expect(await supabase.auth.getSession()).toEqual({ data: { session: null }, error: null });
    expect(read).toHaveBeenCalledWith("sb-project-auth-token");
    expect(createClient).not.toHaveBeenCalled();
  });
  it("does not require access to local storage for a public page", async () => {
    const { mayHaveSession } = await import("./client");
    visit().mockImplementation(() => {
      throw new Error("Storage denied");
    });
    expect(mayHaveSession()).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });
  it.each([
    ["#access_token=fixture", null],
    ["?code=fixture", null],
    ["", "opaque"],
  ])("defers session parsing to the SDK for %s", async (url, stored) => {
    visit(url!, stored);
    const { mayHaveSession, supabase, browserClient } = await import("./client");
    expect(mayHaveSession()).toBe(true);
    await Promise.all([browserClient(), supabase.auth.getSession(), browserClient()]);
    expect(createClient).toHaveBeenCalledExactlyOnceWith(
      "https://project.example.test",
      "local-test",
      {
        global: { fetch: expect.any(Function) },
        auth: { storageKey: "sb-project-auth-token", persistSession: true, autoRefreshToken: true },
      },
    );
    expect(getSession).toHaveBeenCalledOnce();
  });
  it.each(["pending", "retry"])(
    "withholds old credentials and defers a new sign-in during %s sign-out",
    async (state) => {
      const { signOutKey } = await import("./sign-out");
      const { browserClient, mayHaveSession, supabase } = await import("./client");
      const read = visit("#access_token=fixture");
      read.mockImplementation((key) => (key === signOutKey ? state : "opaque"));
      expect(mayHaveSession()).toBe(false);
      expect(await supabase.auth.getSession()).toEqual({ data: { session: null }, error: null });
      expect(getSession).not.toHaveBeenCalled();
      expect(createClient).not.toHaveBeenCalled();
      await browserClient();
      expect(createClient).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        expect.objectContaining({ auth: expect.objectContaining({ detectSessionInUrl: false }) }),
      );
    },
  );

  it("a failed initialisation cannot poison a later sign-in", async () => {
    visit();
    const { browserClient, mayHaveSession } = await import("./client");
    createClient.mockImplementationOnce(() => {
      throw new Error("temporarily unavailable");
    });
    await expect(browserClient()).rejects.toThrow("temporarily unavailable");
    expect(mayHaveSession()).toBe(false);
    await browserClient();
    expect(mayHaveSession()).toBe(true);
    expect(createClient).toHaveBeenCalledTimes(2);
  });
});
