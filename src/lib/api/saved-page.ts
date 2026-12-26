// Checks the one file the browser button saves on a person's own computer against its seal. It
// runs in the reader's browser, so the page inside the file never reaches Legibility.
import { z } from "zod";
import { parseStatement } from "./seal-statement";

/** The part of a saved file that holds the seal. The button writes it (legibility-worker/button). */
const HOLDER = /<script type="application\/json" id="sealed-page">([\s\S]*?)<\/script>/;
const held = z.object({ statement: z.string(), files: z.record(z.string(), z.base64()) });

export type FileCheck = {
  /** The seal inside the file is the seal on this receipt. */
  same: boolean;
  files: { name: string; ok: boolean }[];
};

async function sha256(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Null when the file is not one the button saved. */
export async function checkSavedPage(text: string, statement: string): Promise<FileCheck | null> {
  const inside = HOLDER.exec(text)?.[1];
  if (!inside) return null;
  let saved: z.infer<typeof held>;
  try {
    saved = held.parse(JSON.parse(inside));
  } catch {
    return null;
  }
  const said = parseStatement(statement);
  const files = [];
  for (const { name, sha256: sealed } of said.kind === "page" ? said.files : []) {
    const body = saved.files[name];
    const bytes = body && Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    files.push({ name, ok: !!bytes && (await sha256(bytes)) === sealed });
  }
  return { same: saved.statement === statement, files };
}
