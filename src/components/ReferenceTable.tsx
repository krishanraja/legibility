import { curly } from "@/lib/curly";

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
    <div className="reference-table border-y-[3px] border-ink" data-kind={kind}>
      <table aria-label={label} role="table" className="w-full text-left text-base">
        <thead role="rowgroup" className="label-line border-b border-hairline">
          <tr role="row">
            {columns.map((title) => (
              <th
                scope="col"
                role="columnheader"
                key={title}
                className="whitespace-nowrap py-3 pr-4"
              >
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
                      className={"py-3 pr-4 " + (errors ? "font-mono font-medium" : "font-[650]")}
                    >
                      {value}
                    </th>
                  );
                }
                const className = !errors ? "tabular-nums" : i === 0 ? "font-mono font-medium" : "";
                return (
                  <td role="cell" className={"py-3 pr-4 " + className} key={columns[i]}>
                    {(!errors || i === 0) && (
                      <span aria-hidden="true" className="column-label text-muted-foreground">
                        {columns[i]}{" "}
                      </span>
                    )}
                    <span>{!errors || i === 0 ? value : curly(value)}</span>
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
