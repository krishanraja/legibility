import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isRecordJob, isSealJob } from "./github-note.server";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const now = Date.parse("2026-12-26T05:40:00Z");
const good = {
  iss: "https://token.actions.githubusercontent.com",
  aud: "https://legibility.io",
  repository: "krishanraja/legibility-worker",
  job_workflow_ref:
    "krishanraja/legibility-worker/.github/workflows/record-daily.yml@refs/heads/main",
  ref: "refs/heads/main",
  event_name: "schedule",
  nbf: now / 1000 - 60,
  exp: now / 1000 + 300,
};
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
function note(change: object = {}, head: object = {}, key = privateKey) {
  const body = `${part({ alg: "RS256", kid: "one", ...head })}.${part({ ...good, ...change })}`;
  return `Bearer ${body}.${sign("sha256", Buffer.from(body), key).toString("base64url")}`;
}
const fetched = vi.fn();
beforeEach(() => {
  fetched
    .mockReset()
    .mockImplementation(async () =>
      Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "one" }] }),
    );
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => vi.unstubAllGlobals());

describe("GitHub's signed note", () => {
  it("lets in the daily record job on main", async () => {
    expect(await isRecordJob(note(), now)).toBe(true);
    expect(fetched).toHaveBeenCalledWith(
      "https://token.actions.githubusercontent.com/.well-known/jwks",
      expect.objectContaining({ redirect: "error" }),
    );
  });

  it.each([
    ["another repository", { repository: "someone/else" }],
    ["another workflow", { job_workflow_ref: good.job_workflow_ref.replace("record-daily", "ci") }],
    ["another branch", { ref: "refs/heads/test" }],
    ["a pull request", { event_name: "pull_request" }],
    ["another audience", { aud: "https://other.example" }],
    ["another issuer", { iss: "https://issuer.example" }],
    ["an old note", { exp: now / 1000 - 1 }],
    ["a note for later", { nbf: now / 1000 + 120 }],
  ])("refuses %s before asking for any key", async (_, change) => {
    expect(await isRecordJob(note(change), now)).toBe(false);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("refuses a note GitHub did not sign", async () => {
    expect(await isRecordJob(note({}, {}, stranger), now)).toBe(false);
    expect(await isRecordJob(note({}, { kid: "two" }), now)).toBe(false);
    expect(await isRecordJob(note({}, { alg: "none" }), now)).toBe(false);
    expect(await isRecordJob(null, now)).toBe(false);
    expect(await isRecordJob("Bearer a.b", now)).toBe(false);
  });

  it("asks for the keys once in five minutes, however many notes arrive", async () => {
    const later = now + 200_000;
    for (let n = 0; n < 5; n++) expect(await isRecordJob(note(), later)).toBe(true);
    expect(fetched).not.toHaveBeenCalled();
    const next = now + 300_000;
    for (let n = 0; n < 5; n++)
      expect(await isRecordJob(note({ exp: next / 1000 + 300 }), next)).toBe(true);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("lets in this app's daily seal job and refuses the worker's note", async () => {
    const seal = {
      repository: "krishanraja/legibility",
      job_workflow_ref: "krishanraja/legibility/.github/workflows/seal-daily.yml@refs/heads/main",
    };
    expect(await isSealJob(note(seal), now)).toBe(true);
    expect(await isSealJob(note(), now)).toBe(false);
    expect(await isRecordJob(note(seal), now)).toBe(false);
  });

  it("refuses when GitHub's keys cannot be read, and checks against today's clock", async () => {
    fetched.mockRejectedValue(new Error("down"));
    const later = now + 3_600_000;
    expect(await isRecordJob(note({ exp: later / 1000 + 300 }), later)).toBe(false);
    expect(await isRecordJob(note({ exp: 1 }))).toBe(false);
  });
});
