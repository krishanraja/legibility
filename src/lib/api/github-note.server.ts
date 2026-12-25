// How Legibility knows the daily record job. GitHub signs a note, good for minutes, that names
// the repository, branch and workflow that asked for it. No password is stored on either side.
import { createPublicKey, verify, type JsonWebKey } from "node:crypto";
import { z } from "zod";
import { APP_ORIGIN } from "@/config/product";

const ISSUER = "https://token.actions.githubusercontent.com";
const REPOSITORY = "krishanraja/legibility-worker";

const header = z.object({ alg: z.literal("RS256"), kid: z.string() });
const claims = z.object({
  iss: z.literal(ISSUER),
  aud: z.literal(APP_ORIGIN),
  repository: z.literal(REPOSITORY),
  job_workflow_ref: z.literal(`${REPOSITORY}/.github/workflows/record-daily.yml@refs/heads/main`),
  ref: z.literal("refs/heads/main"),
  event_name: z.enum(["schedule", "workflow_dispatch"]),
  nbf: z.number(),
  exp: z.number(),
});
const keySet = z.object({
  keys: z.array(z.looseObject({ kid: z.string(), kty: z.literal("RSA") })),
});

type Keys = z.infer<typeof keySet>["keys"];
let held: { keys: Keys; until: number } | null = null;
/** GitHub's keys, asked for at most once in five minutes however many notes arrive. */
async function gitHubKeys(now: number): Promise<Keys> {
  if (held && now < held.until) return held.keys;
  const response = await fetch(`${ISSUER}/.well-known/jwks`, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  held = { ...keySet.parse(await response.json()), until: now + 300_000 };
  return held.keys;
}

/** True only for a note GitHub signed for the record job on main, now. */
export async function isRecordJob(authorization: string | null, now = Date.now()) {
  const token = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(authorization ?? "");
  if (!token) return false;
  const [, head, body, signature] = token;
  try {
    const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString()) as unknown;
    const { kid } = header.parse(read(head));
    const said = claims.parse(read(body));
    const seconds = now / 1000;
    if (said.nbf > seconds + 60 || said.exp < seconds) return false;
    const jwk = (await gitHubKeys(now)).find((key) => key.kid === kid);
    return (
      !!jwk &&
      verify(
        "sha256",
        Buffer.from(`${head}.${body}`),
        createPublicKey({ key: jwk as JsonWebKey, format: "jwk" }),
        Buffer.from(signature, "base64url"),
      )
    );
  } catch {
    return false;
  }
}
