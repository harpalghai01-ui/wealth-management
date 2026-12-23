import { comparePerformance, profitToDate } from "@/lib/calc";
import { formatPrice } from "@/lib/format";
import { requireAuthenticated } from "@/lib/auth";
import { getDashboard } from "@/lib/portfolio";
import { selectedKinds, selectedPortfolioIds, selectedSchemeIds } from "@/lib/selection";

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  const safe = /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  await requireAuthenticated();
  const dashboard = await getDashboard();
  const url = new URL(request.url);
  const allPortfolioIds = dashboard.portfolios.map((portfolio) => portfolio.id);
  const filteredIds = selectedPortfolioIds(allPortfolioIds, url.searchParams.get("ids") ?? undefined);
  const kinds = selectedKinds(url.searchParams.get("kinds") ?? undefined);
  const allSchemeIds = dashboard.portfolios
    .filter((portfolio) => filteredIds.includes(portfolio.id))
    .flatMap((portfolio) => portfolio.investments)
    .filter((investment) => kinds.includes(investment.kind))
    .map((investment) => investment.id);
  const schemeIds = selectedSchemeIds(allSchemeIds, url.searchParams.get("schemes") ?? undefined);

  const investments = dashboard.portfolios
    .filter((portfolio) => filteredIds.includes(portfolio.id))
    .flatMap((portfolio) => portfolio.investments)
    .filter((investment) => kinds.includes(investment.kind) && schemeIds.includes(investment.id))
    .sort(comparePerformance);

  const lines = [
    [
      "Portfolio",
      "Scheme",
      "Type",
      "Invested",
      "First investment date",
      "Latest investment date",
      "Current value",
      "Profit / loss",
      "Redeemable",
      "Current NAV",
      "Break-even NAV",
    ].map(csvCell).join(","),
    ...investments.map((investment) => {
      const investmentDates = investment.tranches.map((tranche) => tranche.startDate).sort();
      return [
        csvCell(investment.portfolioName),
        csvCell(investment.ticker && investment.ticker !== investment.name ? `${investment.ticker} · ${investment.name}` : investment.name),
        csvCell(investment.kind),
        csvCell(investment.metrics.invested),
        csvCell(investmentDates[0] ?? ""),
        csvCell(investmentDates.at(-1) ?? ""),
        csvCell(investment.metrics.currentValue),
        csvCell(profitToDate(investment.metrics)),
        csvCell(investment.metrics.redeemableValue),
        csvCell(investment.price !== null ? formatPrice(investment.price) : ""),
        csvCell(investment.breakEvenPrice !== null ? formatPrice(investment.breakEvenPrice) : ""),
      ].join(",");
    }),
  ];

  return new Response(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=portfolio-export.csv",
    },
  });
}
