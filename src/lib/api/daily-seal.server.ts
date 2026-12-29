// Daily sealing of the starter shop set. The job stays off until LEGIBILITY_DAILY_SEAL is on.
// Public pages never name these shops unless LEGIBILITY_NAMED_RECORD is on.
import { z } from "zod";
import shops from "@/data/seal-shops.json";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sealCapture } from "./capture.server";
import { isOn } from "./switches";
import { confirmedLookup } from "./unavailable";

const shop = z.object({
  domain: z.string(),
  home: z.string().url(),
  terms: z.string().url(),
});
export const STARTER_SHOPS = z.array(shop).length(50).parse(shops.shops);

export type DailySealReport = {
  skipped: boolean;
  sealed: number;
  failed: number;
  shops: number;
};

/** Seal the terms page of each starter shop. A shop that refuses is counted and left. */
export async function runDailySeal(): Promise<DailySealReport> {
  if (!isOn("dailySeal"))
    return { skipped: true, sealed: 0, failed: 0, shops: STARTER_SHOPS.length };
  let sealed = 0;
  let failed = 0;
  for (const entry of STARTER_SHOPS) {
    const terms = await sealCapture(entry.terms, "daily", "returns");
    if (terms.ok) sealed++;
    else {
      const home = await sealCapture(entry.home, "daily", "homepage");
      if (home.ok) sealed++;
      else failed++;
    }
  }
  return { skipped: false, sealed, failed, shops: STARTER_SHOPS.length };
}

const named = z.array(
  z.object({
    shop: z.string(),
    page: z.string(),
    stamped_at: z.string(),
    id: z.string(),
  }),
);

/** Named results for a public page. Empty while the named-record switch is off. */
export async function namedRecord() {
  if (!isOn("namedRecord")) return [];
  return confirmedLookup(
    "named record",
    () =>
      supabaseAdmin
        .from("shop_captures")
        .select("id,shop,page,stamped_at")
        .eq("source", "daily")
        .order("stamped_at", { ascending: false })
        .limit(100),
    named,
  );
}
