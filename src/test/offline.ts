import { afterEach } from "vitest";

// Unit tests must supply their own HTTP responses. Install the fallback
// directly so vi.unstubAllGlobals() returns to this, never to the network.
// Report a swallowed request too. Do not include URLs, headers or bodies.
let missed = 0;
globalThis.fetch = async () => {
  missed++;
  throw new Error("Unmocked fetch in the offline test suite.");
};

afterEach(() => {
  const count = missed;
  missed = 0;
  if (count) throw new Error("Offline test attempted " + count + " unmocked fetch call(s).");
});
