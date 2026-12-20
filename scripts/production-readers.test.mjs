import { test } from "node:test";
import assert from "node:assert/strict";
import { measure } from "./production-readers.mjs";
const ladder = "  - [2026-12-07, 24]\n  - [2026-12-14, 32]";
const state = "before\n<!-- north-star-state {} --> stale\nafter";
const time = Date.parse("2026-12-20T23:59:00Z");
const response = (count) =>
  new Response(null, { headers: { "Content-Range": count ? "0-0/" + count : "*/0" } });
test("counts external keys once per UTC week and preserves surrounding text", async () => {
  const calls = [];
  const next = await measure(
    time,
    (date) => {
      calls.push(date);
      return response(27);
    },
    state,
    ladder,
  );
  assert.deepEqual(calls, ["2026-12-14", "2026-12-07"]);
  assert.match(next, /"urgency":2/);
  assert.match(next, /^before\n.*27 against 32.*\nafter$/);
  assert.equal(next, await measure(time, () => response(27), next, ladder));
});
test("empty verified weeks can be zero", async () => {
  const next = await measure(time, () => response(0), state, ladder);
  assert.match(next, /"current":0/);
  assert.match(next, /"urgency":5/);
});
test("missing evidence never becomes zero", async () => {
  for (const r of [
    new Response(null),
    new Response(null, { status: 403 }),
    new Response(null, { headers: { "content-range": "0-0/*" } }),
  ]) {
    await assert.rejects(
      measure(time, () => r, state, ladder),
      /No exact/,
    );
  }
  await assert.rejects(
    measure(time, () => response(12), state, ""),
    /ladder/,
  );
});
