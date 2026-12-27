import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { canonical, canSign, opened, publicKeys, signed } from "./signing.server";

const secret = (type: "ed25519" | "x25519" = "ed25519") =>
  generateKeyPairSync(type as "ed25519")
    .privateKey.export({ format: "der", type: "pkcs8" })
    .toString("base64");

// The key of RFC 8037, appendix A, whose public half, thumbprint and signature are all published.
const SEED = "nWGxne_9WmC6hEr0kuwsxERJxWl7MmkZcDusAxyuf2A";
const RFC_KEY = Buffer.concat([
  Buffer.from("302e020100300506032b657004220420", "hex"),
  Buffer.from(SEED, "base64url"),
]).toString("base64");

beforeEach(() => {
  process.env.LEGIBILITY_SIGNING_KEY = RFC_KEY;
});
afterEach(() => {
  delete process.env.LEGIBILITY_SIGNING_KEY;
  delete process.env.LEGIBILITY_RETIRED_KEYS;
});

describe("the canonical form of RFC 8785", () => {
  it("matches the example in section 3.2.3", () => {
    const value = {
      // Read from text, as the RFC writes them.
      numbers: JSON.parse(
        "[333333333.33333329, 1E30, 4.50, 2e-3, 0.000000000000000000000000001]",
      ) as number[],
      string: "\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"\u002f",
      literals: [null, true, false],
    };
    expect(canonical(value)).toBe(
      '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}',
    );
  });

  it("orders keys by code unit and refuses a number JSON cannot hold", () => {
    expect(canonical({ "\u20ac": 1, b: 2, a: 3, "1": 4 })).toBe('{"1":4,"a":3,"b":2,"€":1}');
    expect(() => canonical({ share: Number.NaN })).toThrow("finite");
  });
});

describe("Legibility's signature", () => {
  it("publishes the key of RFC 8037 under the thumbprint that document gives", () => {
    expect(publicKeys().keys).toEqual([
      {
        kty: "OKP",
        crv: "Ed25519",
        x: "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo",
        kid: "kPrK_qmxVWaYVA9wwBF6Iuo3vVzz7TxHCTwXBygrS4k",
        alg: "EdDSA",
        use: "sig",
      },
    ]);
  });

  it("signs the same finding the same way, whatever order its fields came in", () => {
    const token = signed("finding+jws", { b: 1, a: [true, null] });
    expect(signed("finding+jws", { a: [true, null], b: 1 })).toBe(token);
    expect(opened("finding+jws", token)).toEqual({ a: [true, null], b: 1 });
  });

  it("does not accept a changed finding, another kind, another signer or something else", () => {
    const token = signed("finding+jws", { result: "fail" });
    const [head, , mark] = token.split(".");
    const forged = Buffer.from('{"result":"pass"}').toString("base64url");
    expect(opened("finding+jws", `${head}.${forged}.${mark}`)).toBeNull();
    expect(opened("receipt+jws", token)).toBeNull();
    for (const other of ["", "a.b", "a.b.c", `${token}.d`]) {
      expect(opened("finding+jws", other)).toBeNull();
    }
    process.env.LEGIBILITY_SIGNING_KEY = secret();
    expect(opened("finding+jws", token)).toBeNull();
  });

  it("still opens findings signed with a key that has since been replaced", () => {
    const token = signed("finding+jws", { result: "pass" });
    const [{ kty, crv, x }] = publicKeys().keys;
    process.env.LEGIBILITY_SIGNING_KEY = secret();
    process.env.LEGIBILITY_RETIRED_KEYS = JSON.stringify([{ kty, crv, x }]);
    expect(publicKeys().keys).toHaveLength(2);
    expect(opened("finding+jws", token)).toEqual({ result: "pass" });
  });

  it("signs nothing without a key, and refuses a key of another kind", () => {
    delete process.env.LEGIBILITY_SIGNING_KEY;
    expect(canSign()).toBe(false);
    expect(publicKeys()).toEqual({ keys: [] });
    expect(() => signed("finding+jws", {})).toThrow("not set");
    process.env.LEGIBILITY_SIGNING_KEY = secret("x25519");
    expect(() => canSign()).toThrow("Ed25519");
  });
});
