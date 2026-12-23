import { notFound } from "next/navigation";
import { formatPrice } from "@/lib/format";
import { requireAuthenticated } from "@/lib/auth";
import { findInvestment, getDashboard } from "@/lib/portfolio";

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  const safe = /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAuthenticated();
  const { id } = await params;
  const dashboard = await getDashboard();
  const investment = await findInvestment(id, dashboard);
  if (!investment) notFound();

  const rows = [
    ["Date", "Type", "Units", "Amount", "NAV", "Gross", "Exit load", "Net", "Comment"].map(csvCell).join(","),
    ...investment.tranches.flatMap((tranche) => [
      [
        csvCell(tranche.startDate),
        csvCell("Tranche"),
        csvCell(tranche.units ?? ""),
        csvCell(tranche.amount),
        csvCell(tranche.buyPrice !== null ? formatPrice(tranche.buyPrice) : ""),
        csvCell(""),
        csvCell(""),
        csvCell(""),
        csvCell("Purchase"),
      ].join(","),
      ...tranche.allocations.map((allocation) => [
        csvCell(allocation.date),
        csvCell("Redemption"),
        csvCell(allocation.units),
        csvCell(-allocation.net),
        csvCell(""),
        csvCell(allocation.gross),
        csvCell(allocation.exitLoad),
        csvCell(allocation.net),
        csvCell("Redeemed"),
      ].join(",")),
    ]),
  ];

  return new Response(rows.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename=${investment.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-export.csv`,
    },
  });
}
