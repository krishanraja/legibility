import { afterEach, describe, expect, it, vi } from "vitest";
import fixture from "@/test/fixtures/outside-stamp.json";
import { CLOCK_URL, ClockError, clockRequest, readStamp, stampText } from "./outside-clock";

const reply = Buffer.from(fixture.reply, "base64");
const at = "2026-12-25T14:42:47.000Z";

/** The real reply with some bytes replaced by others of the same length. */
function changed(from: string, to: string, last = false) {
  const text = reply.toString("hex");
  const where = last ? text.lastIndexOf(from) : text.indexOf(from);
  expect(where).toBeGreaterThan(-1);
  expect(to).toHaveLength(from.length);
  return Buffer.from(text.slice(0, where) + to + text.slice(where + from.length), "hex");
}
const why = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return (error as Error).message;
  }
  return "accepted";
};

describe("checking an outside clock's stamp", () => {
  it("reads the second DigiCert signed over exactly this text", () => {
    expect(readStamp(reply, fixture.text)).toBe(at);
    expect(readStamp(reply, fixture.text, Buffer.from("4673f5ce2fbaee1e", "hex"))).toBe(at);
  });

  it("refuses another text, another request, and a refusal", () => {
    expect(why(() => readStamp(reply, fixture.text + " "))).toBe("The stamp is for another text.");
    expect(why(() => readStamp(reply, fixture.text, Buffer.alloc(8, 1)))).toBe(
      "The stamp answers another request.",
    );
    expect(why(() => readStamp(changed("3003020100", "3003020102"), fixture.text))).toBe(
      "The clock did not grant a stamp.",
    );
  });

  it("refuses a changed time, because the signature no longer fits", () => {
    const later = changed(
      Buffer.from("20261225144247Z").toString("hex"),
      Buffer.from("20251225144247Z").toString("hex"),
    );
    expect(why(() => readStamp(later, fixture.text))).toBe(
      "The signed part does not match the time.",
    );
    const nonsense = changed(
      Buffer.from("20261225144247Z").toString("hex"),
      Buffer.from("20261225144247X").toString("hex"),
    );
    expect(why(() => readStamp(nonsense, fixture.text))).toBe("The stamp has no readable time.");
  });

  it("refuses a changed signature", () => {
    const tail = reply.subarray(-4).toString("hex");
    expect(why(() => readStamp(changed(tail, "00000000", true), fixture.text))).toBe(
      "The signature is not good.",
    );
  });

  it("refuses a reply that is not a signed SHA-256 time stamp", () => {
    expect(why(() => readStamp(changed("2a864886f70d010702", "2a864886f70d010701"), ""))).toBe(
      "The reply holds no signature.",
    );
    expect(
      why(() => readStamp(changed("2a864886f70d0109100104", "2a864886f70d0109100105"), "")),
    ).toBe("The reply is not a time stamp.");
    // Two of the outer lists name SHA-256 first. The third is the stamp's own.
    const info = Buffer.from("3031300d0609608648016503040201").toString();
    expect(info).toBeTruthy();
    expect(
      why(() =>
        readStamp(
          changed("3031300d0609608648016503040201", "3031300d0609608648016503040202"),
          fixture.text,
        ),
      ),
    ).toBe("The stamp uses another kind of fingerprint.");
    expect(
      why(() =>
        readStamp(
          changed("300d06096086480165030402010500a081d1", "300d06096086480165030402090500a081d1"),
          fixture.text,
        ),
      ),
    ).toBe("The stamp uses an unknown signature.");
  });

  it("refuses a signer that is missing or may not stamp time", () => {
    const serial = "0210084fdc334f7e454edbc30f8ff9921835";
    expect(
      why(() => readStamp(changed(serial, serial.replace("fdc3", "fdc4"), true), fixture.text)),
    ).toBe("The reply came without the signer's certificate.");
  });

  it("refuses bytes that are cut short or badly formed", () => {
    expect(why(() => readStamp(reply.subarray(0, 4000), fixture.text))).toBe(
      "The reply is cut short.",
    );
    expect(why(() => readStamp(Buffer.from("3085ffffffffff", "hex"), fixture.text))).toBe(
      "The reply is not well formed.",
    );
  });
});

describe("asking the clock", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends only a fingerprint, in the form the clock expects", () => {
    const request = clockRequest(fixture.text, Buffer.from("4673f5ce2fbaee1e", "hex"));
    expect(request).toHaveLength(69);
    expect(request.toString("hex")).toContain("02084673f5ce2fbaee1e0101ff");
    expect(request.toString("latin1")).not.toContain("shop.example");
  });

  it("does not take a good stamp made for another request", async () => {
    const fetched = vi.fn(async () => new Response(new Uint8Array(reply)));
    vi.stubGlobal("fetch", fetched);
    await expect(stampText(fixture.text)).rejects.toThrow("The stamp answers another request.");
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(CLOCK_URL);
    expect(init.method).toBe("POST");
  });

  it("says so when the clock does not answer", async () => {
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    await expect(stampText("x")).rejects.toThrow(ClockError);
  });
});
