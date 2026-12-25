/** Stands in for a database query: every step returns the same query, and awaiting it answers. */
export function query(answer: unknown, steps: unknown[][] = []): PromiseLike<unknown> {
  const made: object = new Proxy(
    {},
    {
      get(_, step) {
        if (step === "then")
          return (ok: (value: unknown) => unknown, no: (reason: unknown) => unknown) =>
            (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)).then(
              ok,
              no,
            );
        return (...args: unknown[]) => {
          steps.push([step, ...args]);
          return made;
        };
      },
    },
  );
  return made as PromiseLike<unknown>;
}
