"use client";

import { Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { ActivityRows } from "@/components/dashboard";
import type { ActivityItem } from "@/lib/types";

export function HistorySearch({ items }: { items: ActivityItem[] }) {
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => `${item.summary} ${item.occurredOn} ${item.type}`.toLowerCase().includes(needle));
  }, [items, query]);

  return (
    <section className="gw-panel gw-reveal">
      <div className="gw-panel-title">
        <h2>
          Ledger <span className="gw-count">{visible.length}</span>
        </h2>
        <label className="gw-search">
          <Search size={15} aria-hidden="true" />
          <input aria-label="Search history" placeholder="Search history" value={query} onChange={(event) => setQuery(event.target.value)} />
          {query ? (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </label>
      </div>
      <ActivityRows items={visible} />
    </section>
  );
}
