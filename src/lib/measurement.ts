import { APP_ORIGIN } from "@/config/product";
import { invitationId, utmValue } from "./api/attribution";
import { FAILURE_REASONS } from "./api/readability";
import { GA_MEASUREMENT_ID, GA_SCRIPT_SRC } from "./google-tag";

// A new page starts without third-party scripts. Only add a route here
// when its address is safe for a page-view provider to see.
const pages = new Set([
  "/",
  "/check",
  "/about/bot",
  "/answers",
  "/docs",
  "/docs/quickstart",
  "/docs/mcp",
  "/docs/api/read-product",
  "/docs/api/resolve-product",
  "/docs/rate-limits",
  "/docs/errors",
  "/docs/webhooks",
  "/privacy",
  "/terms",
  "/takedown",
  "/founding-200",
  "/readability",
  "/why",
  "/dashboard",
  "/dashboard/usage",
  "/dashboard/keys",
  "/dashboard/billing",
  "/dashboard/webhooks",
  "/dashboard/metrics",
  "/dashboard/waitlist",
  ...FAILURE_REASONS.map((reason) => `/why/${reason}`),
  ...Object.keys(import.meta.glob("../content/answers/*.md", { query: "?raw" })).map((path) =>
    path.replace("../content", "").slice(0, -3),
  ),
]);

export function safeMeasurementPage(url: URL, referrer: string): boolean {
  if (url.origin !== APP_ORIGIN || !pages.has(url.pathname) || url.username || url.password)
    return false;
  if (url.hash && !/^#(?:check|pricing|method|faq|main-content)$/.test(url.hash)) return false;
  // A provider can see document.referrer even when we omit it from our events.
  if (referrer) {
    try {
      const from = new URL(referrer);
      if (
        from.href !== from.origin + "/" &&
        (from.origin !== url.origin ||
          !pages.has(from.pathname) ||
          from.search ||
          from.hash ||
          from.username ||
          from.password)
      )
        return false;
    } catch {
      return false;
    }
  }
  for (const [key, value] of url.searchParams) {
    if (url.searchParams.getAll(key).length !== 1) return false;
    if (key === "utm_content" && invitationId(value)) continue;
    if (!["utm_source", "utm_medium", "utm_campaign"].includes(key) || !utmValue(value))
      return false;
  }
  return true;
}

type Properties = Record<string, unknown>;
type Event = { event: string; properties?: Properties; [field: string]: unknown };
const allowed = new Set([
  "token",
  "distinct_id",
  "$device_id",
  "$session_id",
  "$window_id",
  "$lib",
  "$lib_version",
  "product",
  "readable",
  "reason",
  "method",
  "error",
  "status",
  "emailed",
  "signed_in",
  "plan",
  "channel",
  "invitation_id",
  "$exception_type",
  "$exception_message",
  "boundary",
  "deliberate",
]);

// SDK defaults include full referrers and the original landing URL. Never
// forward these or a raw exception, stack, form value, key or profile update.
export function filterMeasurement(event: Event, page: URL): Event | null {
  if (!safeMeasurementPage(page, "")) return null;
  const properties: Properties = {
    product: "legibility",
    $current_url: page.origin + page.pathname,
    $pathname: page.pathname,
  };
  for (const [name, value] of Object.entries(event.properties ?? {})) {
    if (allowed.has(name) && ["boolean", "number", "string"].includes(typeof value))
      properties[name] = value;
  }
  return { ...event, properties };
}

type ProductMetrics = {
  init: (key: string, options: Properties) => void;
  capture?: (event: string, properties: Properties) => void;
};
type MetricsWindow = Window & {
  posthog?: ProductMetrics;
  gtag?: (...args: unknown[]) => void;
  dataLayer?: IArguments[];
};

let started = false;
let pending: [string, Properties][] | undefined;

// A single-page navigation can change the address after either SDK loaded.
// Avoid events on local fixtures, previews, or a pending sign-in callback.
export function canMeasureNow() {
  try {
    return (
      typeof window !== "undefined" &&
      safeMeasurementPage(new URL(window.location.href), document.referrer)
    );
  } catch {
    return false;
  }
}

export function sendMeasurement(event: string, properties: Properties) {
  if (!canMeasureNow()) return;
  const ph = (globalThis as { posthog?: ProductMetrics }).posthog;
  if (ph?.capture) ph.capture(event, properties);
  else if (pending && pending.length < 12) pending.push([event, properties]);
}

function script(src: string) {
  const tag = document.createElement("script");
  tag.async = true;
  tag.referrerPolicy = "no-referrer";
  tag.src = src;
  return tag;
}

// Supabase strips credentials as part of session recovery. Inspect the live
// address at this boundary instead of loading either tag in the SSR head.
export function startMeasurement() {
  if (started || typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!safeMeasurementPage(url, document.referrer)) return;
    started = true;
    const w = window as MetricsWindow;
    const queue = (w.dataLayer ??= []);
    w.gtag = function () {
      // eslint-disable-next-line prefer-rest-params -- gtag consumes the native arguments object.
      queue.push(arguments);
    };
    w.gtag("js", new Date());
    w.gtag("config", GA_MEASUREMENT_ID, {
      page_location: url.origin + url.pathname,
      page_referrer: "",
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    document.head.appendChild(script(GA_SCRIPT_SRC));

    const tag = script("https://us-assets.i.posthog.com/static/array.js");
    pending = [];
    tag.onerror = () => {
      pending = undefined;
    };
    tag.onload = () => {
      try {
        if (!safeMeasurementPage(new URL(w.location.href), document.referrer)) return;
        const ph = w.posthog;
        ph?.init("phc_uNKPzXzC9QCgkZo2VcTmpwVTNuKtZpghXdeuA5ciBBaz", {
          api_host: "https://us.i.posthog.com",
          person_profiles: "identified_only",
          autocapture: false,
          disable_session_recording: true,
          disable_surveys: true,
          capture_pageview: true,
          capture_pageleave: true,
          capture_exceptions: false,
          before_send: (event: Event) => filterMeasurement(event, new URL(w.location.href)),
        });
        for (const [event, fields] of pending ?? []) ph?.capture?.(event, fields);
      } catch {
        // A blocked or unavailable SDK cannot interrupt sign-in or activation.
      } finally {
        pending = undefined;
      }
    };
    document.head.appendChild(tag);
  } catch {
    pending = undefined;
  }
}
