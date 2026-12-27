import { createServerFn } from "@tanstack/react-start";

// The server side of the front page that shows what our own test shopper could do at each shop. The rules live in
// shop-visit.server.ts.

/** The record to draw, or null while LEGIBILITY_VISITS is off and the homepage shows. */
export const frontPageData = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./shop-visit.server")).frontPage(),
);

/** Whether the front page is the shopper's record, so the homepage check has its own address. */
export const frontPageOpen = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./switches")).isOn("visits"),
);
