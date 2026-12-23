"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { saveLatestNavAction, type ActionResult } from "@/app/actions";
import { DataTable, type ColumnDef } from "@/components/ui/data-table-bulk-actions";
import { formatDate, kindLabel } from "@/lib/format";
import type { Kind } from "@/lib/types";

type NavRow = {
  id: string;
  name: string;
  kind: Kind;
  nav: number | null;
  date: string | null;
  source: "manual" | "integration" | "yahoo" | "existing" | null;
};

function NavEditor({ investmentId, nav }: { investmentId: string; nav: number | null }) {
  const [state, action] = useActionState(saveLatestNavAction, { error: "" } satisfies ActionResult);
  const [changed, setChanged] = useState(false);
  return (
    <form action={action} className="gw-nav-edit">
      <input type="hidden" name="investmentId" value={investmentId} />
      <input
        id={`nav-${investmentId}`}
        aria-label="NAV"
        name="price"
        type="number"
        min="0.0001"
        step="0.0001"
        defaultValue={nav ?? ""}
        required
        onChange={() => setChanged(true)}
      />
      <NavSaveButton saved={Boolean(state.saved && !changed)} />
      {state.error ? <span className="gw-error">{state.error}</span> : null}
    </form>
  );
}

function NavSaveButton({ saved }: { saved: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="gw-mini" type="submit" disabled={pending}>
      {pending ? "Saving…" : saved ? "Saved" : "Save"}
    </button>
  );
}

const columns: ColumnDef<NavRow>[] = [
  {
    accessorKey: "name",
    header: "Investment Name",
    cell: ({ row, getValue }) => <Link href={`/investments/${row.id}`}>{getValue<string>()}</Link>,
  },
  {
    accessorKey: "kind",
    header: "Asset Type",
    cell: ({ getValue }) => kindLabel[getValue<Kind>()],
  },
  {
    accessorKey: "nav",
    header: "Latest NAV",
    meta: { align: "right" },
    cell: ({ row }) => <NavEditor investmentId={row.id} nav={row.nav} />,
  },
  {
    accessorKey: "date",
    header: "NAV Date",
    cell: ({ getValue }) => {
      const date = getValue<string | null>();
      return date ? formatDate(date) : "No NAV entered";
    },
  },
  {
    accessorKey: "source",
    header: "Source",
    cell: ({ getValue }) => {
      const source = getValue<NavRow["source"]>();
      return source === "integration"
        ? "Integration"
        : source === "yahoo"
          ? "Yahoo Finance"
          : source === "manual"
            ? "Manual"
            : source === "existing"
              ? "Previously saved"
              : "—";
    },
  },
];

export function LatestNavsTable({ investments }: { investments: NavRow[] }) {
  return (
    <section className="gw-panel gw-reveal gw-section-gap">
      <DataTable
        label="Latest NAVs"
        title="Investment NAVs"
        description="One row per investment; the latest dated NAV is used for valuation"
        data={investments}
        columns={columns}
        searchPlaceholder="Search investments"
        getRowId={(row) => row.id}
        empty="No investments to show."
      />
    </section>
  );
}
