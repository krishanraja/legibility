import { createServerFn } from "@tanstack/react-start";

// The server side of the front page that shows where our own AI shopper stopped. The rules live in
// shop-visit.server.ts.

/** The record to draw, or null while LEGIBILITY_VISITS is off and the older front page shows. */
export const frontPageData = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./shop-visit.server")).frontPage(),
);
