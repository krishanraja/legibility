type ReferenceTableProps = {
  label: string;
  kind: "errors" | "metrics";
  columns: string[];
  rows: string[][];
};

/**
 * Keep one set of values and headers when a row stacks. Some browsers drop
 * native table roles after a display change, so state the relationships too.
 */
export function ReferenceTable({ label, kind, columns, rows }: ReferenceTableProps) {
  const errors = kind === "errors";
  const key = errors ? 1 : 0;
  return (
    <div className="reference-table rounded-md border border-hairline" data-kind={kind}>
      <table aria-label={label} role="table" className="w-full text-left text-sm">
        <thead
          role="rowgroup"
          className="bg-surface font-mono text-xs uppercase tracking-widest text-muted-foreground"
        >
          <tr role="row">
            {columns.map((title) => (
              <th scope="col" role="columnheader" key={title} className="px-4 py-3">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-hairline">
          {rows.map((row) => (
            <tr role="row" key={row[key]}>
              {row.map((value, i) => {
                if (i === key) {
                  return (
                    <th
                      key={columns[i]}
                      scope="row"
                      role="rowheader"
                      className="px-4 py-3 font-mono font-medium"
                    >
                      {value}
                    </th>
                  );
                }
                const className = !errors
                  ? "font-mono text-xs tabular-nums"
                  : i === 0
                    ? "font-mono text-signal"
                    : "text-muted-foreground";
                return (
                  <td role="cell" className={"px-4 py-3 " + className} key={columns[i]}>
                    {(!errors || i === 0) && (
                      <span aria-hidden="true" className="column-label text-muted-foreground">
                        {columns[i]}{" "}
                      </span>
                    )}
                    <span>{value}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
