import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SaleAnswer } from "./sale-answer";
import { createLimiter, limitPublicRequest } from "./rate-limit";

// The server side of the receipt, the look-up page and a bought page. The rules live in
// seal.server.ts, sale-check.server.ts and sealed-order.server.ts.

const byId = z.object({ id: z.string().max(64) });
const perMinute = createLimiter(30, 60_000);

async function current(): Promise<Request> {
  const { getRequest } = await import("@tanstack/react-start/server");
  return getRequest();
}

export const readReceipt = createServerFn({ method: "GET" })
  .validator(byId)
  .handler(async ({ data }) => (await import("./seal.server")).getReceipt(data.id));

/** Whether the look-up page is open. Its route answers "not found" while it is not. */
export const lookupOpen = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./switches")).isOn("lookup"),
);

export type LookupResult = { ok: true; answer: SaleAnswer } | { ok: false; message: string };
export const lookUp = createServerFn({ method: "POST" })
  .validator(z.object({ url: z.string().max(4096) }))
  .handler(async ({ data }): Promise<LookupResult> => {
    const { isOn } = await import("./switches");
    if (!isOn("lookup")) return { ok: false, message: "The look-up is not open yet." };
    const request = await current();
    if (limitPublicRequest(perMinute, request))
      return { ok: false, message: "Too many look-ups. Wait a minute, then try again." };
    const { answerSale } = await import("./sale-check.server");
    const got = await answerSale(data, "page", request);
    return got.status === 200
      ? { ok: true, answer: got.body }
      : { ok: false, message: "Enter one public product page address, such as https://…" };
  });

export const orderPage = createServerFn({ method: "POST" })
  .validator(z.object({ url: z.string(), day: z.string().nullable() }))
  .handler(async ({ data }) => {
    const { orderRequest, orderSealedPage } = await import("./sealed-order.server");
    const { APP_ORIGIN } = await import("@/config/product");
    const order = orderRequest.safeParse(data);
    if (!order.success || limitPublicRequest(perMinute, await current()))
      return { state: "failed" as const };
    return orderSealedPage(order.data, process.env.APP_BASE_URL ?? APP_ORIGIN);
  });

export const readSealedPage = createServerFn({ method: "GET" })
  .validator(byId)
  .handler(async ({ data }) => (await import("./sealed-order.server")).sealedPage(data.id));

export const readProof = createServerFn({ method: "POST" })
  .validator(byId.extend({ after: z.iso.date().nullable() }))
  .handler(async ({ data }) =>
    (await import("./sealed-order.server")).proofDays(data.id, data.after),
  );
