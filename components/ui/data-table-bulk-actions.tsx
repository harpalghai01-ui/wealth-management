"use client";

import { useMemo, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

export type ColumnDef<TData, TValue = unknown> = {
  accessorKey: keyof TData & string;
  header: string;
  meta?: { label?: string; align?: "left" | "right" };
  cell?: (ctx: { getValue: <V = TValue>() => V; row: TData }) => ReactNode;
};

export function Button({
  variant = "default",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "outline" }) {
  return <button type={type} className={`${variant === "outline" ? "gw-mini" : "gw-button"} ${className}`} {...props} />;
}

export function DataTable<TData extends { id: string }>({
  label,
  title,
  description,
  data,
  columns,
  initialSortKey,
  searchPlaceholder = "Search",
  columnToggle = false,
  getRowId,
  toolbar,
  summarize,
  compareRows,
  rowClassName,
  empty = "Nothing to show.",
}: {
  label: string;
  title?: string;
  description?: string;
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  initialSortKey?: keyof TData & string;
  searchPlaceholder?: string;
  columnToggle?: boolean;
  getRowId: (row: TData) => string;
  toolbar?: ReactNode;
  summarize?: (rows: TData[]) => Record<string, ReactNode>;
  compareRows?: (a: TData, b: TData) => number;
  rowClassName?: (row: TData) => string | undefined;
  empty?: string;
}) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(() => initialSortKey ?? columns[0]?.accessorKey ?? null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [hidden, setHidden] = useState<string[]>([]);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const visible = columns.filter((column) => !hidden.includes(column.accessorKey));
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = needle
      ? data.filter((row) =>
          columns.some((column) => String(row[column.accessorKey] ?? "").toLowerCase().includes(needle)),
        )
      : data;
    const copy = [...rows];
    if (compareRows) {
      copy.sort(compareRows);
    } else if (sortKey) {
      copy.sort((a, b) => {
        const left = a[sortKey as keyof TData];
        const right = b[sortKey as keyof TData];
        const bothNumbers = typeof left === "number" && typeof right === "number";
        const result = bothNumbers ? left - right : String(left ?? "").localeCompare(String(right ?? ""));
        return sortDir === "asc" ? result : -result;
      });
    }
    return copy;
  }, [columns, compareRows, data, query, sortDir, sortKey]);
  const totals = summarize && filtered.length ? summarize(filtered) : null;

  function toggleSort(key: string) {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("asc");
      return;
    }
    setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
  }

  return (
    <div className="gw-sheet-block">
      <div className="gw-sheet-head">
        <div>
          {title ? <h2>{title}</h2> : null}
          {description ? <p>{description}</p> : null}
        </div>
        <div className="gw-sheet-tools">
          {toolbar}
          <input
            type="search"
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {columnToggle ? (
            <div className="gw-sheet-menu">
              <Button variant="outline" aria-expanded={columnsOpen} onClick={() => setColumnsOpen((open) => !open)}>
                Columns
              </Button>
              {columnsOpen ? (
                <div>
                  {columns.map((column) => (
                    <label className="gw-check" key={column.accessorKey}>
                      <input
                        type="checkbox"
                        checked={!hidden.includes(column.accessorKey)}
                        onChange={() =>
                          setHidden((keys) =>
                            keys.includes(column.accessorKey)
                              ? keys.filter((key) => key !== column.accessorKey)
                              : [...keys, column.accessorKey],
                          )
                        }
                      />
                      {column.meta?.label ?? column.header}
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="gw-sheet-scroll">
        <table className="gw-sheet" aria-label={label}>
          <thead>
            <tr>
              {visible.map((column) => (
                <th key={column.accessorKey} className={column.meta?.align === "right" ? "is-right" : undefined}>
                  {compareRows ? column.header : (
                    <button type="button" onClick={() => toggleSort(column.accessorKey)}>
                      {column.header}
                      {sortKey === column.accessorKey ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length ? (
              filtered.map((row) => {
                const id = getRowId(row);
                return (
                  <tr key={id} className={rowClassName?.(row)}>
                    {visible.map((column) => {
                      const value = row[column.accessorKey];
                      return (
                        <td key={column.accessorKey} className={column.meta?.align === "right" ? "is-right" : undefined}>
                          {column.cell ? column.cell({ getValue: () => value as never, row }) : String(value ?? "")}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={visible.length}>{query ? `No matches for “${query}”.` : empty}</td>
              </tr>
            )}
          </tbody>
          {totals ? (
            <tfoot>
              <tr>
                {visible.map((column, index) => (
                  <td key={column.accessorKey} className={column.meta?.align === "right" ? "is-right" : undefined}>
                    {totals[column.accessorKey] ?? (index === 0 ? "Total" : "")}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <div className="gw-sheet-foot">
        <span>
          {filtered.length} {filtered.length === 1 ? "row" : "rows"}
        </span>
      </div>
    </div>
  );
}
