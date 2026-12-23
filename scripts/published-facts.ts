// The publishing commands share the same project and exact-count checks
// as the operations reader. Only already validated fields reach a file or log.
import { readFileSync, renameSync, writeFileSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { postgrest, records } from "./production-readers.mjs";

export async function sync(
  target: "plans" | "calibration",
  params: Record<string, string>,
  build: (rows: unknown) => object,
) {
  const file = `src/data/${target}.json`;
  const out = resolve(import.meta.dir, "..", file);
  const args = process.argv.slice(2);
  const check = args[0] === "--check";
  if (args.length !== Number(check)) {
    console.error(`Usage: bun scripts/sync-${target}.ts [--check]`);
    process.exitCode = 1;
    return;
  }
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const config = readFileSync(resolve(import.meta.dir, "../supabase/config.toml"), "utf8");
  const project = config.match(/^project_id\s*=\s*"([a-z0-9]+)"/m)?.[1];
  const local = !process.env.GITHUB_ACTIONS && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base ?? "");
  if (!base || !key || (!local && (!project || base !== `https://${project}.supabase.co`))) {
    console.error("::error::Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for this project.");
    process.exitCode = 1;
    return;
  }
  const table = target === "plans" ? "plans" : "golden_eval_runs";
  let body: string;
  try {
    const response = await postgrest(base, key)(table, params);
    const input = await records(response, params.limit ? Number(params.limit) : undefined);
    body = JSON.stringify(build(input), null, 2) + "\n";
  } catch {
    console.error(
      `::error::Could not verify ${table}. Check access, completeness and values. Keep the last verified file. See docs-internal/legibility-operations.md.`,
    );
    process.exitCode = 1;
    return;
  }
  if (check) {
    if (readFileSync(out, "utf8") !== body) {
      console.error(
        `::error::${file} differs from ${table}. Review the change before running bun scripts/sync-${target}.ts.`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(`${file} matches ${table}.`);
    return;
  }
  const tmp = out + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, body, { flag: "wx" });
    renameSync(tmp, out);
  } finally {
    rmSync(tmp, { force: true });
  }
  console.log(`Updated ${file} from ${table}.`);
}
