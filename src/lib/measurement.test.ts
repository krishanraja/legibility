import { afterEach, expect, it, vi } from "vitest";
import { filterMeasurement, safeMeasurementPage } from "./measurement";
import { renderErrorPage } from "./error-page";
import { reportError, throwTestError } from "./error-reporting";

const origin = "https://legibility.io";
const page = (path = "/") => new URL(path, origin);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([
  "/",
  "/#check",
  "/check#pricing",
  "/docs/api/read-product",
  "/dashboard/usage",
  "/?utm_source=business&utm_campaign=spring&utm_content=legibility:shop.1",
  "/answers/how-can-an-ai-agent-get-typed-product-data-from-a-url-or-barcode",
  "/why/js_shell",
])("permits recognised destinations %s", (path) => {
  expect(safeMeasurementPage(page(path), "")).toBe(true);
  expect(safeMeasurementPage(page(path), origin + "/docs")).toBe(true);
  expect(safeMeasurementPage(page(path), "https://claude.ai/")).toBe(true);
});
it.each([
  "/?code=hidden",
  "/?utm_campaign=a&utm_campaign=b",
  "/?utm_content=hidden",
  "/?session_id=hidden",
  "/?utm_source=192.0.2.1",
  "/?utm_medium=owner%40example.test",
  "/?utm_source=sale&box=private",
  "/dashboard#access_token=hidden",
  "/#refresh_token=hidden",
  "/account/any",
  "/why/unknown",
  "/answers/customer",
  "https://name:password@legibility.io/",
])("starts no scripts on a potentially identifying URL %#", (path) =>
  expect(safeMeasurementPage(page(path), "")).toBe(false),
);
it.each([
  "not a link",
  "https://shop.example/cart",
  origin + "/docs?note=personal",
  origin + "/hidden",
  origin + "/docs#code",
  "https://owner@example.test/",
])("guards a referring URL %#", (ref) => expect(safeMeasurementPage(page(), ref)).toBe(false));

it("does not forward raw URLs, profile updates, contact details or stacks", () => {
  const event = {
    event: "sign_up",
    properties: {
      $set: { residence: "hidden" },
      $referrer: "hidden",
      $current_url: "hidden",
      $exception_stack_trace_raw: "hidden",
      plan: "free",
      channel: "direct",
      status: 200,
      email: "hidden",
      readable: false,
      method: { hidden: true },
    },
  };
  const clean = filterMeasurement(event, page("/?utm_source=public"));
  expect(clean?.properties).toEqual({
    product: "legibility",
    $current_url: origin + "/",
    $pathname: "/",
    plan: "free",
    channel: "direct",
    status: 200,
    readable: false,
  });
  expect(JSON.stringify(clean)).not.toContain("hidden");
  expect(filterMeasurement(event, page("/dashboard?code=secret"))).toBeNull();
});
it("reports diagnostic categories without forwarding arbitrary content", () => {
  vi.stubGlobal("window", { location: page() });
  vi.stubGlobal("document", { referrer: "" });
  const capture = vi.fn();
  vi.stubGlobal("posthog", { capture });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const err = new TypeError("private");
  reportError(err, { boundary: "tanstack_root_error_component", note: "private" });
  reportError("private", { boundary: "private" });
  throwTestError("private");
  expect(capture.mock.calls).toHaveLength(3);
  expect(capture.mock.calls[0]).toEqual([
    "$exception",
    expect.objectContaining({ $exception_type: "TypeError", boundary: "root" }),
  ]);
  expect(JSON.stringify([capture.mock.calls, log.mock.calls])).not.toContain("private");
});
it("the fallback HTML cannot boot third-party scripts on a callback", () => {
  const error = renderErrorPage();
  expect(error).not.toMatch(/posthog|googletagmanager|gtag\(/i);
  expect(error).toContain("Try again");
});

it.each([
  "http://127.0.0.1:3510/",
  "https://preview.example.test/docs",
  "http://legibility.io/",
  "https://legibility.io:8443/",
  "https://legibility.io.example.test/",
])("keeps test activity off production providers on %s", async (visit) => {
  const ga = vi.fn();
  const ph = vi.fn();
  const append = vi.fn();
  const url = new URL(visit);
  vi.stubGlobal("window", { location: url });
  vi.stubGlobal("document", {
    referrer: "",
    head: { appendChild: append },
    createElement: () => ({}),
  });
  vi.stubGlobal("gtag", ga);
  vi.stubGlobal("posthog", { capture: ph });
  const { startMeasurement } = await import("./measurement");
  const { trackGrowth, capture } = await import("./analytics");
  startMeasurement();
  trackGrowth("test_run", undefined, "direct");
  capture("check_returned", { readable: true });
  expect(safeMeasurementPage(url, "")).toBe(false);
  expect(filterMeasurement({ event: "test_run" }, url)).toBeNull();
  expect(append).not.toHaveBeenCalled();
  expect(ga).not.toHaveBeenCalled();
  expect(ph).not.toHaveBeenCalled();
});

async function loadTags() {
  vi.resetModules();
  const tags: HTMLScriptElement[] = [];
  const capture = vi.fn();
  const init = vi.fn();
  const view = { location: page(), posthog: { init, capture }, dataLayer: [] as IArguments[] };
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", {
    referrer: "",
    createElement: () => ({}),
    head: { appendChild: (script: HTMLScriptElement) => tags.push(script) },
  });
  const measurement = await import("./measurement");
  return { ...measurement, view, tags, capture, init };
}

it("starts once on a clean return, bounds the queue and filters again when sending", async () => {
  const { view, startMeasurement, sendMeasurement, tags, init, capture } = await loadTags();
  view.location = page("/dashboard#access_token=fixture");
  startMeasurement();
  expect(tags).toHaveLength(0);
  view.location = page("/dashboard");
  startMeasurement();
  startMeasurement();
  expect(tags).toHaveLength(2);
  expect(tags.every((tag) => tag.async && tag.referrerPolicy === "no-referrer")).toBe(true);
  expect(view.dataLayer[1][2]).toMatchObject({
    page_location: origin + "/dashboard",
    page_referrer: "",
  });
  for (let index = 0; index < 15; index++) sendMeasurement("check_returned", { readable: true });
  tags[1].onload?.(new Event("load"));
  expect(init).toHaveBeenCalledOnce();
  expect(capture).toHaveBeenCalledTimes(12);
  const options = init.mock.calls[0][1];
  expect(options).toMatchObject({
    autocapture: false,
    disable_session_recording: true,
    capture_exceptions: false,
  });
  expect(options.before_send({ event: "sign_up" }).properties.$pathname).toBe("/dashboard");
  view.location = page("/dashboard?code=fixture");
  expect(options.before_send({ event: "sign_up" })).toBeNull();
  vi.stubGlobal("posthog", view.posthog);
  const ga = vi.fn();
  vi.stubGlobal("gtag", ga);
  const { trackGrowth } = await import("./analytics");
  trackGrowth("sign_up", null, "direct");
  expect(capture).toHaveBeenCalledTimes(12);
  expect(ga).not.toHaveBeenCalled();
});

it.each(["redirect", "provider error", "failed script"])(
  "drops pending events on %s",
  async (scenario) => {
    const { startMeasurement, sendMeasurement, view, init, capture, tags } = await loadTags();
    startMeasurement();
    sendMeasurement("check_failed", {});
    if (scenario === "redirect") view.location = page("/dashboard?code=fixture");
    if (scenario === "provider error")
      init.mockImplementation(() => {
        throw new TypeError("offline");
      });
    if (scenario === "failed script") tags[1].onerror?.(new Event("error"));
    else tags[1].onload?.(new Event("load"));
    view.location = page();
    init.mockReset();
    tags[1].onload?.(new Event("load"));
    expect(capture).not.toHaveBeenCalled();
  },
);
