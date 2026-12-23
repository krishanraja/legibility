import { createHmac } from "node:crypto";

/** Rate limits use a keyed digest. The database never stores the IP. */
export function ipHash(ip: string, key: string): string {
  return createHmac("sha256", key).update(`founding-ip:${ip}`).digest("hex");
}
