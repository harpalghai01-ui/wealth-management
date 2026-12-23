"use client";

import Link from "next/link";
import { useState } from "react";
import { deleteInvestmentAction, deleteTrancheAction } from "@/app/actions";
import { DeleteControl } from "@/components/delete-control";
import { InvestmentDialog } from "@/components/investment-dialog";
import { TrancheDialog } from "@/components/forms";
import { DataTable, type ColumnDef } from "@/components/ui/data-table-bulk-actions";
import { netProfitOnFullExit, profitToDate, totalInvested } from "@/lib/calc";
import { formatDate, formatPrice, formatUnits, inr, kindLabel, pct, tone } from "@/lib/format";
import type { InvestmentView, TrancheView } from "@/lib/portfolio";

type SchemeRow = {
  id: string;
  kind: InvestmentView["kind"];
  name: string;
  typeLabel: string;
  href: string;
  portfolioId: string;
  portfolio: string;
  exitLoad: string;
  lockin: string;
  invested: number;
  returnBase: number;
  firstInvestedOn: string;
  latestInvestedOn: string;
  redeemOn: string;
  daysLeft: number;
  canRedeem: number;
  nav: string;
  breakEvenNav: string;
  units: string;
  value: number;
  profit: number;
  exitLoadAmount: number;
  redemptionProfit: number;
  profitPct: number | null;
};

type LotRow = {
  id: string;
  scheme: string;
  href: string;
  date: string;
  investment: number;
  nav: string;
  units: string;
  comment: string;
  type: string;
  portfolio: string;
  cashflow: number;
  redeemOn: string;
  days: number;
  canRedeem: number;
  currentNav: string;
  value: number;
  profit: number;
  exitLoadFlag: string;
  exitLoad: number;
  redemptionProfit: number;
  profitPct: number | null;
};

const typeCode = { mf: "MF", stock: "STOCK", etf: "ETF", fd: "FD" } as const;

function money(value: number) {
  return <span className={tone(value)}>{inr(value)}</span>;
}

function schemeTotals(rows: SchemeRow[]) {
  const invested = rows.reduce((sum, row) => sum + row.invested, 0);
  const returnBase = rows.reduce((sum, row) => sum + row.returnBase, 0);
  const profit = rows.reduce((sum, row) => sum + row.profit, 0);
  const ratio = returnBase ? profit / returnBase : null;
  return {
    name: "Total",
    invested: inr(invested),
    canRedeem: inr(rows.reduce((sum, row) => sum + row.canRedeem, 0)),
    value: inr(rows.reduce((sum, row) => sum + row.value, 0)),
    profit: money(profit),
    exitLoadAmount: inr(rows.reduce((sum, row) => sum + row.exitLoadAmount, 0)),
    redemptionProfit: money(rows.reduce((sum, row) => sum + row.redemptionProfit, 0)),
    profitPct: <span className={tone(ratio)}>{pct(ratio)}</span>,
  };
}

function schemeRow(investment: InvestmentView): SchemeRow {
  const starts = investment.tranches.map((tranche) => tranche.startDate).sort();
  const locked = investment.tranches.filter((tranche) => tranche.locked && tranche.metrics.currentValue > 0);
  const redeemOn = locked
    .map((tranche) => tranche.lockEnd)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1);
  const maturity = investment.tranches
    .map((tranche) => tranche.maturityDate)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1);
  const units = investment.tranches.reduce((sum, tranche) => sum + (tranche.remainingUnits ?? 0), 0);
  const profit = profitToDate(investment.metrics);
  return {
    id: investment.id,
    kind: investment.kind,
    name: investment.ticker && investment.ticker !== investment.name ? `${investment.ticker} · ${investment.name}` : investment.name,
    typeLabel: kindLabel[investment.kind],
    href: `/investments/${investment.id}`,
    portfolioId: investment.portfolioId,
    portfolio: investment.portfolioName,
    exitLoad: `${investment.exitRatePct}%`,
    lockin: investment.lockinDays > 0 ? String(investment.lockinDays) : "No lock-in",
    invested: investment.metrics.invested,
    returnBase: totalInvested(investment.metrics),
    firstInvestedOn: starts[0] ?? "",
    latestInvestedOn: starts.at(-1) ?? "",
    redeemOn: investment.kind === "fd" ? (maturity ?? "") : (redeemOn ?? ""),
    daysLeft: locked.length ? Math.max(...locked.map((tranche) => tranche.daysLeft)) : investment.kind === "fd" ? Math.max(0, ...investment.tranches.map((tranche) => tranche.daysLeft)) : 0,
    canRedeem: investment.metrics.redeemableValue,
    nav: investment.kind === "fd" ? "—" : investment.price !== null ? formatPrice(investment.price) : "—",
    breakEvenNav: investment.kind === "fd" || investment.breakEvenPrice === null ? "—" : formatPrice(investment.breakEvenPrice),
    units: investment.kind === "fd" ? "—" : formatUnits(units),
    value: investment.metrics.currentValue,
    profit,
    exitLoadAmount: investment.metrics.exitLoadIfExitAll,
    redemptionProfit: netProfitOnFullExit(investment.metrics),
    profitPct: totalInvested(investment.metrics) ? profit / totalInvested(investment.metrics) : null,
  };
}

function lotRow(investment: InvestmentView, tranche: TrancheView): LotRow {
  const profit = profitToDate(tranche.metrics);
  const remaining = tranche.remainingUnits ?? tranche.remainingPrincipal ?? tranche.metrics.currentValue;
  const comment =
    remaining <= 0.009
      ? "Fully redeemed"
      : tranche.matured
        ? "Matured"
        : tranche.locked
          ? `${tranche.daysLeft} days of lock-in left`
          : tranche.metrics.pricedAtCost
            ? "Valued at cost"
            : "Redeemable";
  return {
    id: tranche.id,
    scheme: investment.ticker && investment.ticker !== investment.name ? `${investment.ticker} · ${investment.name}` : investment.name,
    href: `/tranches/${tranche.id}`,
    date: tranche.startDate,
    investment: tranche.amount,
    nav: tranche.buyPrice !== null ? formatPrice(tranche.buyPrice) : "—",
    units: tranche.units !== null ? formatUnits(tranche.units) : "—",
    comment,
    type: typeCode[investment.kind],
    portfolio: tranche.portfolioName,
    cashflow: -tranche.amount,
    redeemOn: tranche.lockEnd ?? tranche.maturityDate ?? "",
    days: tranche.daysLeft,
    canRedeem: tranche.metrics.redeemableValue,
    currentNav: investment.kind === "fd" ? "—" : tranche.metrics.pricedAtCost ? (tranche.buyPrice !== null ? formatPrice(tranche.buyPrice) : "—") : investment.price !== null ? formatPrice(investment.price) : "—",
    value: tranche.metrics.currentValue,
    profit,
    exitLoadFlag: tranche.metrics.exitLoadIfExitAll > 0 ? "Yes" : "No",
    exitLoad: tranche.metrics.exitLoadIfExitAll,
    redemptionProfit: netProfitOnFullExit(tranche.metrics),
    profitPct: totalInvested(tranche.metrics) ? profit / totalInvested(tranche.metrics) : null,
  };
}

const schemeColumns: ColumnDef<SchemeRow>[] = [
  {
    accessorKey: "name",
    header: "Scheme",
    cell: ({ row, getValue }) => <Link href={row.href}>{getValue<string>()}</Link>,
  },
  {
    accessorKey: "portfolio",
    header: "Portfolio of",
    cell: ({ row, getValue }) => (
      <Link href={`/portfolios/${row.portfolioId}`}>{getValue<string>()}</Link>
    ),
  },
  { accessorKey: "typeLabel", header: "Type" },
  { accessorKey: "exitLoad", header: "Exit load" },
  { accessorKey: "lockin", header: "Lock-in days" },
  { accessorKey: "invested", header: "Amount invested", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "firstInvestedOn", header: "First investment date", cell: ({ getValue }) => formatDate(getValue<string>()) },
  { accessorKey: "latestInvestedOn", header: "Latest investment date", cell: ({ getValue }) => formatDate(getValue<string>()) },
  {
    accessorKey: "redeemOn",
    header: "Proposed redemption",
    cell: ({ getValue }) => (getValue<string>() ? formatDate(getValue<string>()) : "—"),
  },
  { accessorKey: "daysLeft", header: "Days left", meta: { align: "right" } },
  { accessorKey: "canRedeem", header: "Amount I can redeem", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "nav", header: "Current NAV", meta: { align: "right" } },
  { accessorKey: "breakEvenNav", header: "Break-even NAV", meta: { align: "right" } },
  { accessorKey: "units", header: "Units", meta: { align: "right" } },
  { accessorKey: "value", header: "Market value", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "profit", header: "Profit / loss", meta: { align: "right" }, cell: ({ getValue }) => money(getValue<number>()) },
  { accessorKey: "exitLoadAmount", header: "Exit load ₹", meta: { align: "right", label: "Exit load amount" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "redemptionProfit", header: "Redemption profit", meta: { align: "right" }, cell: ({ getValue }) => money(getValue<number>()) },
  { accessorKey: "profitPct", header: "Profit / loss %", meta: { align: "right" }, cell: ({ getValue }) => <span className={tone(getValue<number | null>())}>{pct(getValue<number | null>())}</span> },
];

const lotColumns: ColumnDef<LotRow>[] = [
  {
    accessorKey: "scheme",
    header: "Scheme",
    cell: ({ row, getValue }) => <Link href={row.href}>{getValue<string>()}</Link>,
  },
  { accessorKey: "date", header: "Date", cell: ({ getValue }) => formatDate(getValue<string>()) },
  { accessorKey: "investment", header: "Investment", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "nav", header: "NAV", meta: { align: "right" } },
  { accessorKey: "units", header: "Units", meta: { align: "right" } },
  { accessorKey: "comment", header: "Comments" },
  { accessorKey: "type", header: "Type" },
  { accessorKey: "portfolio", header: "Portfolio" },
  { accessorKey: "cashflow", header: "Cashflow", meta: { align: "right" }, cell: ({ getValue }) => money(getValue<number>()) },
  {
    accessorKey: "redeemOn",
    header: "Proposed redemption",
    cell: ({ getValue }) => (getValue<string>() ? formatDate(getValue<string>()) : "—"),
  },
  { accessorKey: "days", header: "Days", meta: { align: "right" } },
  { accessorKey: "canRedeem", header: "Amount I can redeem", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "currentNav", header: "Current NAV", meta: { align: "right" } },
  { accessorKey: "value", header: "Market value", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "profit", header: "Profit / loss", meta: { align: "right" }, cell: ({ getValue }) => money(getValue<number>()) },
  { accessorKey: "exitLoadFlag", header: "Exit load?" },
  { accessorKey: "exitLoad", header: "Exit load", meta: { align: "right" }, cell: ({ getValue }) => inr(getValue<number>()) },
  { accessorKey: "redemptionProfit", header: "Redemption profit", meta: { align: "right" }, cell: ({ getValue }) => money(getValue<number>()) },
  { accessorKey: "profitPct", header: "% profit", meta: { align: "right" }, cell: ({ getValue }) => <span className={tone(getValue<number | null>())}>{pct(getValue<number | null>())}</span> },
];

export function SchemeTable({
  investments,
  title = "Investments",
  description = "One row per scheme",
  portfolios,
  today,
  showAdd = false,
  stayOnDelete = true,
  showTotals = false,
}: {
  investments: InvestmentView[];
  title?: string;
  description?: string;
  portfolios?: { id: string; name: string }[];
  today?: string;
  showAdd?: boolean;
  stayOnDelete?: boolean;
  showTotals?: boolean;
}) {
  const [dialog, setDialog] = useState<{ mode: "create" | "edit" | "clone"; investment?: InvestmentView } | null>(null);
  const rows = investments.map(schemeRow);
  const columns: ColumnDef<SchemeRow>[] = [
    ...schemeColumns,
    {
      accessorKey: "id",
      header: "Actions",
      meta: { label: "Actions" },
      cell: ({ row }) => {
        const investment = investments.find((item) => item.id === row.id);
        return (
          <span className="gw-row-actions">
            {investment && portfolios && today ? (
              <>
                <button type="button" className="gw-mini" onClick={() => setDialog({ mode: "edit", investment })}>
                  Edit
                </button>
                <button type="button" className="gw-mini" onClick={() => setDialog({ mode: "clone", investment })}>
                  Clone
                </button>
              </>
            ) : null}
            <DeleteControl
              action={deleteInvestmentAction}
              label="Delete"
              confirm={`Permanently delete ${row.name}, including every holding, redemption, valuation, integration, and activity record for it in all portfolios?`}
              fields={stayOnDelete ? { investmentId: row.id, stay: "1" } : { investmentId: row.id }}
            />
          </span>
        );
      },
    },
  ];
  const fallbackPortfolio = portfolios?.[0]?.id ?? "";
  return (
    <section className="gw-panel gw-reveal">
      <DataTable
        label={title}
        title={title}
        description={description}
        data={rows}
        columns={columns}
        searchPlaceholder="Search schemes"
        columnToggle
        getRowId={(row) => row.id}
        empty="No investments yet."
        summarize={showTotals ? schemeTotals : undefined}
        toolbar={
          showAdd && portfolios && today ? (
            <button type="button" className="gw-button" onClick={() => setDialog({ mode: "create" })}>
              Add investment
            </button>
          ) : null
        }
      />
      {dialog && portfolios && today ? (
        <InvestmentDialog
          mode={dialog.mode}
          investment={dialog.investment}
          portfolios={portfolios}
          portfolioId={dialog.investment?.portfolioId ?? investments[0]?.portfolioId ?? fallbackPortfolio}
          today={today}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </section>
  );
}

export function TrancheSheet({
  investment,
  tranches,
  title = "Tranches",
  description = "One row per purchase",
}: {
  investment: InvestmentView;
  tranches?: TrancheView[];
  title?: string;
  description?: string;
}) {
  const [dialog, setDialog] = useState<{ mode: "edit" | "clone"; tranche?: TrancheView } | null>(null);
  const allTranches = tranches ?? investment.tranches;
  const rows: LotRow[] = [
    ...allTranches.map((tranche) => lotRow(investment, tranche)),
    ...allTranches.flatMap((tranche) =>
      tranche.allocations.map((allocation) => ({
        id: `redemption-${tranche.id}-${allocation.date}-${allocation.units}`,
        scheme: investment.ticker && investment.ticker !== investment.name ? `${investment.ticker} · ${investment.name}` : investment.name,
        href: `/tranches/${tranche.id}`,
        date: allocation.date,
        investment: -allocation.net,
        nav: "—",
        units: formatUnits(allocation.units),
        comment: "Redeemed",
        type: "REDEMPTION",
        portfolio: investment.portfolioName,
        cashflow: -allocation.net,
        redeemOn: "",
        days: 0,
        canRedeem: 0,
        currentNav: "—",
        value: -allocation.net,
        profit: -allocation.net,
        exitLoadFlag: allocation.exitLoad > 0 ? "Yes" : "No",
        exitLoad: allocation.exitLoad,
        redemptionProfit: 0,
        profitPct: null,
      })),
    ),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const columns: ColumnDef<LotRow>[] = [
    ...lotColumns,
    {
      accessorKey: "id",
      header: "Actions",
      meta: { label: "Actions" },
      cell: ({ row }) => {
        if (row.id.startsWith("redemption-")) return null;
        const tranche = allTranches.find((item) => item.id === row.id);
        return (
          <span className="gw-row-actions">
            {tranche ? (
              <>
                <button type="button" className="gw-mini" onClick={() => setDialog({ mode: "edit", tranche })}>
                  Edit
                </button>
                <button type="button" className="gw-mini" onClick={() => setDialog({ mode: "clone", tranche })}>
                  Clone
                </button>
              </>
            ) : null}
            <DeleteControl
              action={deleteTrancheAction}
              label="Delete"
              confirm={`Delete the ${formatDate(row.date)} tranche?`}
              fields={{ trancheId: row.id, stay: "1" }}
            />
          </span>
        );
      },
    },
  ];
  return (
    <section className="gw-panel gw-reveal">
      <DataTable
        label={title}
        title={title}
        description={description}
        data={rows}
        columns={columns}
        searchPlaceholder="Search tranches"
        columnToggle
        getRowId={(row) => row.id}
        empty="No tranches yet."
      />
      {dialog && dialog.tranche ? (
        <TrancheDialog
          mode={dialog.mode}
          investmentId={investment.id}
          kind={investment.kind}
          today={new Date().toISOString().slice(0, 10)}
          tranche={dialog.tranche}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </section>
  );
}
