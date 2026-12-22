// fetch() for an address a visitor typed.
//
// /api/check fetches whatever domain it is given, so the address has to be a public website at
// every step, not only the first: a public site can answer with a redirect to a private one.
// Redirects are therefore followed by hand, and each step meets the same rules as the domain
// typed in (normaliseDomainInput), plus a look at where the name actually resolves.
import { lookup } from "node:dns/promises";
import { BlockList, isIPv6 } from "node:net";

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

export function isPublicAddress(ip: string): boolean {
  if (isIPv6(ip)) return GLOBAL_V6.check(ip, "ipv6") && !RESERVED_V6.check(ip, "ipv6");
  return !PRIVATE_V4.check(ip, "ipv4");
}

/** A name lookup cannot be cancelled, so the caller's time limit is raced against it. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    work.then(resolve, reject);
  });
}

async function assertPublic(url: URL, signal: AbortSignal): Promise<void> {
  const target = normaliseDomainInput(`${url.protocol}//${url.host}`);
  if ("error" in target) throw new NotPublicError(target.error);
  const found = await untilAborted(lookup(target.host, { all: true }), signal);
  if (!found.every((a) => isPublicAddress(a.address))) {
    throw new NotPublicError("That host is not reachable from the public internet.");
  }
}

/** Fetch a public page, checking every redirect before it is followed. */
export async function publicFetch(
  start: string,
  init: Omit<RequestInit, "redirect"> & { signal: AbortSignal },
): Promise<Response> {
  let url = new URL(start);
  for (let step = 0; step <= MAX_REDIRECTS; step++) {
    await assertPublic(url, init.signal);
    const res = await fetch(url, { ...init, redirect: "manual" });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return res;
    await res.body?.cancel();
    url = new URL(next, url);
  }
  throw new Error("too many redirects");
}
