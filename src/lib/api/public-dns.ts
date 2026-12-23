// Keep the resolver replaceable in the offline CLI rehearsal. Bun and Node
// do not necessarily dispatch node:dns/promises through Bun.dns.
import { lookup } from "node:dns/promises";

export const publicDns = {
  addresses: (host: string) => lookup(host, { all: true }),
};
