import { createServerFn } from "@tanstack/react-start";
import type { Trick } from "./catalogue";
import type { Story } from "./story";

// What the two pages of the site that belong to the street need to know. The street itself is
// served by src/routes/practice.$.ts. Both answer null while the street is shut.

export type Street = {
  /** Today's errand, the same one for everybody. */
  today: string;
  /** The errand somebody chose for their agent, and the obstacles they asked for by name. */
  chosen: { code: string; tricks: Trick[] | null } | null;
  /** A repeat order from one of the shops, to show what a year of it comes to. */
  year: { first: number; each: number; thing: string; shop: string };
  /** The run an AI agent did for us. */
  example: Story | null;
};

/** What the page that explains the street shows. */
export const aboutStreet = createServerFn({ method: "GET" })
  .validator((input: { errand: string }) => ({ errand: String(input.errand).slice(0, 20) }))
  .handler(async ({ data }): Promise<Street | null> => {
    if (!(await import("./pass.server")).practiceKey()) return null;
    const [{ EXAMPLE }, { storyOf }, { yearAt }, { chosenTricks, goodCode }] = await Promise.all([
      import("./example"),
      import("./story"),
      import("./score"),
      import("./world"),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const code = data.errand.toLowerCase();
    return {
      today,
      chosen: goodCode(code, today) ? { code, tricks: chosenTricks(code) } : null,
      year: yearAt("2026-12-27", "ovel"),
      example: storyOf(EXAMPLE),
    };
  });

/** A finished run, from the line in its address. */
export const readStory = createServerFn({ method: "GET" })
  .validator((input: { run: string }) => ({ run: String(input.run).slice(0, 14_000) }))
  .handler(async ({ data }): Promise<Story | null> => {
    const { practiceKey, openRun } = await import("./pass.server");
    const key = practiceKey();
    const run = key && openRun(key, data.run);
    return run ? (await import("./story")).storyOf(run) : null;
  });
