import { beforeEach, describe, expect, it, vi } from "vitest";

// The routes of the shop record: who gets in, and that each part is shut until it is switched on.
const h = vi.hoisted(() => ({
  job: vi.fn(),
  state: vi.fn(),
  keep: vi.fn(),
  seal: vi.fn(),
  sale: vi.fn(),
}));
vi.mock("@/lib/api/github-note.server", () => ({ isRecordJob: h.job }));
vi.mock("@/lib/api/kept-day.server", () => ({ recordState: h.state, keepDay: h.keep }));
vi.mock("@/lib/api/seal.server", () => ({ handleSealPage: h.seal }));
vi.mock("@/lib/api/sale-check.server", () => ({ handleCheckSale: h.sale }));

import { LookupUnavailable } from "@/lib/api/unavailable";
import { Route as record } from "./internal/record";
import { Route as checkSale } from "./v1/check_sale";
import { Route as sealPage } from "./v1/seal_page";

type Handlers = Record<string, (ctx: { request: Request }) => Promise<Response>>;
const send = (route: unknown, method: string) =>
  (route as { options: { server: { handlers: Handlers } } }).options.server.handlers[method]({
    request: new Request("https://legibility.io/x", {
      method,
      headers: { authorization: "Bearer a.b.c" },
    }),
  });

beforeEach(() => {
  vi.resetAllMocks();
  for (const answer of [h.state, h.keep, h.seal, h.sale])
    answer.mockImplementation(async () => Response.json({ ok: true }));
});

describe("the daily record's hand-off", () => {
  it("lets in the job and nobody else", async () => {
    h.job.mockResolvedValue(false);
    for (const method of ["GET", "POST"]) expect((await send(record, method)).status).toBe(401);
    expect(h.state).not.toHaveBeenCalled();
    expect(h.keep).not.toHaveBeenCalled();
    h.job.mockResolvedValue(true);
    for (const method of ["GET", "POST"]) expect((await send(record, method)).status).toBe(200);
    expect(h.job).toHaveBeenLastCalledWith("Bearer a.b.c");
  });
});

describe("the button's call and the sale answer", () => {
  it("answer their own method, and say so when the store is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await send(sealPage, "POST")).status).toBe(200);
    expect((await send(sealPage, "GET")).status).toBe(405);
    expect((await send(checkSale, "GET")).status).toBe(200);
    expect((await send(checkSale, "POST")).status).toBe(405);
    h.sale.mockRejectedValue(new LookupUnavailable("kept page", undefined));
    expect((await send(checkSale, "GET")).status).toBe(503);
  });
});
