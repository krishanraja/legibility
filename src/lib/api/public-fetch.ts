// fetch() for an address a visitor typed.
//
// /api/check fetches whatever domain it is given, so the address has to be a public website at
// every step, not only the first: a public site can answer with a redirect to a private one.
// Redirects are therefore followed by hand, and each step meets the same rules as the domain
// typed in (normaliseDomainInput), plus a look at where the name actually resolves.
import { publicDns } from "./public-dns";
import type { LookupAddress } from "node:dns";
import { BlockList, isIP, isIPv4, isIPv6, type LookupFunction } from "node:net";
import { Agent } from "undici";

import { normaliseDomainInput } from "@/lib/api/readability";

const MAX_REDIRECTS = 5;

/** The site pointed at something that is not a public website, so nothing was fetched from it. */
export class NotPublicError extends Error {
  constructor(why: string) {
    super(why);
    this.name = "NotPublicError";
  }
}

// Loopback, private, link-local, shared, documentation, benchmarking, multicast and reserved.
const PRIVATE_V4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  PRIVATE_V4.addSubnet(net, bits, "ipv4");
}
// Only 2000::/3 is global. 6to4 and Teredo carry an IPv4 address inside, so they are refused.
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet("2000::", 3, "ipv6");
const RESERVED_V6 = new BlockList();
RESERVED_V6.addSubnet("2001::", 23, "ipv6");
RESERVED_V6.addSubnet("2001:db8::", 32, "ipv6");
RESERVED_V6.addSubnet("2002::", 16, "ipv6");
RESERVED_V6.addSubnet("3fff::", 20, "ipv6");

export function isPublicAddress(ip: string): boolean {
  if (isIPv6(ip)) return GLOBAL_V6.check(ip, "ipv6") && !RESERVED_V6.check(ip, "ipv6");
  return isIPv4(ip) && !PRIVATE_V4.check(ip, "ipv4");
}

/** A name lookup cannot be cancelled, so the caller's time limit is raced against it. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    void work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

async function publicAddresses(url: URL, signal: AbortSignal) {
  signal.throwIfAborted();
  if (url.username || url.password) throw new NotPublicError("Credentials are not permitted.");
  const target = normaliseDomainInput(`${url.protocol}//${url.host}`);
  if ("error" in target) throw new NotPublicError(target.error);
  const found = await untilAborted(publicDns.addresses(target.host), signal);
  if (
    !found.length ||
    !found.every((a) => isPublicAddress(a.address) && isIP(a.address) === a.family)
  ) {
    throw new NotPublicError("That host is not reachable from the public internet.");
  }
  return found;
}

type ReadOptions = { headers?: HeadersInit; signal: AbortSignal; proxy?: string };

// Use the validated answers on the socket. A second, independent lookup
// would allow the destination to change while we check its robots policy.
async function fetchPinned(url: URL, found: LookupAddress[], init: ReadOptions, body?: string) {
  const headers = new Headers();
  const requested = new Headers(init.headers);
  // A page read never carries access. Only a message sent on a caller's behalf does.
  for (const name of body === undefined ? ["user-agent", "accept"] : requested.keys()) {
    const value = requested.get(name);
    if (value) headers.set(name, value);
  }
  const options = {
    ...(body === undefined ? {} : { method: "POST", body }),
    headers,
    signal: init.signal,
    redirect: "manual" as const,
    cache: "no-store" as const,
  };
  const first = found[0];
  if ("Bun" in globalThis) {
    // Bun's native fetch ignores Undici dispatchers. Keep the original
    // HTTP authority and TLS server name, and never pool by bare address.
    const destination = new URL(url);
    destination.hostname = first.family === 6 ? "[" + first.address + "]" : first.address;
    headers.set("host", url.host);
    const config = {
      ...options,
      tls: { serverName: url.hostname },
      keepalive: false,
      proxy: init.proxy,
    };
    return fetch(destination, config);
  }
  const pinned: LookupFunction = (name, options, done) => {
    if (name !== url.hostname) return done(new NotPublicError("Unexpected host."), "");
    if (options.all) return done(null, found);
    done(null, first.address, first.family);
  };
  const dispatcher = new Agent({ connect: { lookup: pinned } });
  try {
    const config = { ...options, dispatcher };
    return await fetch(url, config);
  } finally {
    // Graceful close waits for the current body to finish or be cancelled.
    void dispatcher.close();
  }
}

/**
 * Send a message to another company's public agent. Only over https, because it carries the
 * caller's access. A redirect is returned and never followed: it would hand that to another host.
 */
export async function publicPost(
  url: URL,
  body: string,
  init: Omit<ReadOptions, "proxy">,
): Promise<Response> {
  if (url.protocol !== "https:") throw new NotPublicError("Use an https address.");
  return fetchPinned(url, await publicAddresses(url, init.signal), init, body);
}

/** Fetch a public page, checking every redirect before it is followed. */
export async function publicFetch(
  start: string,
  init: ReadOptions,
  beforeRequest?: (url: URL, firstAddress: string) => Promise<void>,
): Promise<Response> {
  let url = new URL(start);
  for (let step = 0; step <= MAX_REDIRECTS; step++) {
    const found = await publicAddresses(url, init.signal);
    await beforeRequest?.(new URL(url), found[0].address);
    init.signal.throwIfAborted();
    const res = await fetchPinned(url, found, init);
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return res;
    await res.body?.cancel();
    url = new URL(next, url);
  }
  throw new Error("too many redirects");
}
