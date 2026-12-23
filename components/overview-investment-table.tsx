"use client";

import Link from "next/link";
import { Star } from "lucide-react";
import { DataTable, type ColumnDef } from "@/components/ui/data-table-bulk-actions";
import { HistoryChartButton } from "@/components/history-chart";
import { toggleInvestmentMarkAction } from "@/app/actions";
import { netProfitOnFullExit, profitToDate, totalInvested } from "@/lib/calc";
import { formatPrice, formatUnits, inr, kindLabel, pct, tone } from "@/lib/format";
import type { InvestmentView } from "@/lib/portfolio";
import type { Kind } from "@/lib/types";

type OverviewInvestmentRow = {
  id: string;
  readOnly: boolean;
  marked: boolean;
  name: string;
  sortName: string;
  kind: Kind;
  invested: number;
  currentNav: string;
  units: string;
  redeemable: number;
  marketValue: number;
  profit: number;
  exitLoad: number;
  redemptionProfit: number;
  profitPct: number | null;
};

const columns: ColumnDef<OverviewInvestmentRow>[] = [
  {
    accessorKey: "marked",
    header: "Mark",
    cell: ({ row }) => (
      <form action={toggleInvestmentMarkAction}>
        <input type="hidden" name="investmentId" value={row.id} />
        <button
          className={`gw-mark-button${row.marked ? " is-marked" : ""}`}
          type="submit"
          aria-label={`${row.marked ? "Unmark" : "Mark"} ${row.name}`}
          title={row.marked ? "Unmark investment" : "Mark investment"}
        >
          <Star size={16} fill={row.marked ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      </form>
    ),
  },
  {
    accessorKey: "name",
    header: "Investment Name",
    cell: ({ row, getValue }) => (
      <span className="gw-overview-investment-name">
        {row.readOnly ? getValue<string>() : <Link href={`/investments/${row.id}`}>{getValue<string>()}</Link>}
        <HistoryChartButton investmentId={row.id} investmentName={row.sortName} kind={row.kind} />
      </span>
    ),
  },
  { accessorKey: "kind", header: "Asset Type", cell: ({ getValue }) => kindLabel[getValue<Kind>()] },
  { accessorKey: "invested", header: "Amount Invested", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "currentNav", header: "Current NAV", meta: { align: "right" } },
  { accessorKey: "units", header: "Units", meta: { align: "right" } },
  { accessorKey: "redeemable", header: "Amount I can redeem", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "marketValue", header: "Current Market value", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "profit", header: "Profit/Loss (Before Exit Load)", meta: { align: "right" }, cell: ({ getValue }) => <span className={tone(getValue<number>())}>{inr(getValue<number>())}</span> },
  { accessorKey: "exitLoad", header: "Exit Load", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "redemptionProfit", header: "Redemption Profit", meta: { align: "right" }, cell: ({ getValue }) => <span className={tone(getValue<number>())}>{inr(getValue<number>())}</span> },
  { accessorKey: "profitPct", header: "Profit Loss %", meta: { align: "right" }, cell: ({ getValue }) => <span className={tone(getValue<number | null>())}>{pct(getValue<number | null>())}</span> },
];

export function OverviewInvestmentTable({
  investments,
  readOnly = false,
}: {
  investments: InvestmentView[];
  readOnly?: boolean;
}) {
  const rows = investments.map((investment) => {
    const profit = profitToDate(investment.metrics);
    const invested = totalInvested(investment.metrics);
    return {
      id: investment.id,
      readOnly,
      marked: investment.marked,
      name: investment.ticker && investment.ticker !== investment.name
        ? `${investment.ticker} · ${investment.name}`
        : investment.name,
      sortName: investment.name,
      kind: investment.kind,
      invested: investment.metrics.invested,
      currentNav: investment.kind === "fd" || investment.price === null
        ? "—"
        : formatPrice(investment.price),
      units: investment.kind === "fd"
        ? "—"
        : formatUnits(investment.tranches.reduce((total, tranche) => total + (tranche.remainingUnits ?? 0), 0)),
      basis: invested,
      redeemable: investment.metrics.redeemableValue,
      marketValue: investment.metrics.currentValue,
      profit,
      exitLoad: investment.metrics.exitLoadIfExitAll,
      redemptionProfit: netProfitOnFullExit(investment.metrics),
      profitPct: invested ? profit / invested : null,
    };
  });
  const visibleColumns = readOnly ? columns.filter((column) => column.accessorKey !== "marked") : columns;

  return (
    <section className="gw-panel gw-reveal gw-section-gap">
      <DataTable
        label="Overall investment summary"
        title="Investment summary"
        description="One row per investment across all portfolios"
        data={rows}
        columns={visibleColumns}
        initialSortKey="name"
        searchPlaceholder="Search investments"
        getRowId={(row) => row.id}
        compareRows={(a, b) => Number(b.marked) - Number(a.marked) || a.sortName.localeCompare(b.sortName)}
        rowClassName={(row) => row.marked ? "gw-row-marked" : undefined}
        summarize={(summaryRows) => {
          const sum = (key: "invested" | "basis" | "redeemable" | "marketValue" | "profit" | "exitLoad" | "redemptionProfit") =>
            summaryRows.reduce((total, row) => total + row[key], 0);
          const profit = sum("profit");
          const basis = sum("basis");
          return {
            name: "Total",
            invested: inr(sum("invested")),
            redeemable: inr(sum("redeemable")),
            marketValue: inr(sum("marketValue")),
            profit: <span className={tone(profit)}>{inr(profit)}</span>,
            exitLoad: inr(sum("exitLoad")),
            redemptionProfit: <span className={tone(sum("redemptionProfit"))}>{inr(sum("redemptionProfit"))}</span>,
            profitPct: <span className={tone(basis ? profit / basis : null)}>{pct(basis ? profit / basis : null)}</span>,
          };
        }}
        empty="No investments yet."
      />
    </section>
  );
}
