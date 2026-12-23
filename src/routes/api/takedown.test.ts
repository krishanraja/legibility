import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";

const stub = vi.hoisted(() => ({ single: vi.fn(), insert: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      expect(table).toBe("takedown_requests");
      const query = {
        insert: (value: unknown) => {
          stub.insert(value);
          return query;
        },
        eq: () => query,
        select: () => query,
        abortSignal: () => query,
        single: stub.single,
      };
      return query;
    },
  },
}));
const details = {
  email: "owner@example.test",
  url: "https://workshop.example/Shoe",
  reason: "Wrong item.",
};
const id = randomUUID();
const payload = { ...details, request_id: id };
let count = 0;
async function file(value: unknown = payload) {
  const { Route } = await import("./takedown");
  const request = new Request("https://legibility.io/api/takedown", {
    method: "POST",
    headers: { "x-forwarded-for": "192.0.2." + ++count },
    body: typeof value === "string" ? value : JSON.stringify(value),
  });
  const handlers = Route.options.server!.handlers as {
    POST: (args: { request: Request }) => Promise<Response>;
  };
  return handlers.POST({ request });
}
beforeEach(() => {
  stub.single.mockReset();
  stub.insert.mockClear();
});
it("confirms only the actual new receipt", async () => {
  stub.single.mockResolvedValue({ status: 201, error: null, data: { id } });
  const res = await file();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, request_id: id });
  expect(stub.insert).toHaveBeenCalledWith({ id, ...details });
});
it("issues a new ID for clients that do not supply one", async () => {
  stub.single.mockImplementation(() => ({
    status: 201,
    error: null,
    data: { id: stub.insert.mock.calls[0][0].id },
  }));
  const res = await file(details);
  expect(await res.json()).toEqual({
    ok: true,
    request_id: expect.stringMatching(/^[a-f0-9-]{36}$/),
  });
});
it("returns a confirmed duplicate without changing any row", async () => {
  stub.single
    .mockResolvedValueOnce({ error: { code: "23505" } })
    .mockResolvedValueOnce({ status: 200, error: null, data: details });
  const res = await file();
  expect(await res.json()).toEqual({ ok: true, request_id: id });
  expect(stub.insert).toHaveBeenCalledTimes(1);
});
it.each([
  { email: "other@example.test" },
  { url: "https://other.example" },
  { reason: "different" },
])("does not disclose or replace mismatched details %#", async (change) => {
  stub.single
    .mockResolvedValueOnce({ error: { code: "23505" } })
    .mockResolvedValueOnce({ status: 200, error: null, data: { ...details, ...change } });
  const res = await file();
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "conflict" });
});
it.each([{ error: { message: "private" } }, { data: null }, { data: { id: "no" } }])(
  "rejects false storage success %#",
  async (reply) => {
    stub.single.mockResolvedValue(reply);
    const res = await file();
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("private");
  },
);
it("declines on an outage during reconciliation or initial write", async () => {
  stub.single
    .mockResolvedValueOnce({ error: { code: "23505" } })
    .mockResolvedValueOnce({ data: null })
    .mockRejectedValueOnce(new Error("Unavailable"));
  expect((await file()).status).toBe(503);
  expect((await file()).status).toBe(503);
});
it.each([
  [null, 400],
  ["not json", 400],
  ["🧵".repeat(10000), 413],
  [{ ...payload, url: "" }, 422],
  [{ ...payload, email: "" }, 422],
  [{ ...payload, reason: "" }, 422],
  [{ ...payload, request_id: 1 }, 400],
])("rejects invalid input before storage %#", async (value, status) => {
  expect((await file(value)).status).toBe(status);
  expect(stub.insert).not.toHaveBeenCalled();
});

it("returns a wait before handling a fourth request for the same source address", async () => {
  const { Route } = await import("./takedown");
  const { POST } = Route.options.server!.handlers as {
    POST: (args: { request: Request }) => Promise<Response>;
  };
  const send = () =>
    POST({
      request: new Request("https://site.example.test/api/takedown", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.10" },
        body: "{",
      }),
    });
  for (let n = 0; n < 3; n++) expect((await send()).status).toBe(400);
  const blocked = await send();
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  expect(blocked.headers.get("cache-control")).toBe("no-store");
  expect(stub.insert).not.toHaveBeenCalled();
});

it.each(["initial", "duplicate"])("does not confirm a provisional %s reply", async (step) => {
  if (step === "duplicate")
    stub.single.mockResolvedValueOnce({ status: 409, error: { code: "23505" } });
  stub.single.mockResolvedValueOnce({
    status: 202,
    error: null,
    data: step === "initial" ? { id } : details,
  });
  const res = await file();
  expect(res.status).toBe(503);
  expect((await res.json()).error).toBe("storage_failed");
});
