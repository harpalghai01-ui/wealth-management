import { PortfolioLevel } from "@/components/portfolio-level";
import { getDashboard } from "@/lib/portfolio";
import { selectedKinds, selectedPortfolioIds, selectedSchemeIds } from "@/lib/selection";

export default async function PortfoliosPage({ searchParams }: { searchParams: Promise<{ ids?: string; kinds?: string; schemes?: string }> }) {
  const query = await searchParams;
  const dashboard = await getDashboard();
  const selectedIds = selectedPortfolioIds(
    dashboard.portfolios.map((portfolio) => portfolio.id),
    query.ids,
  );
  const activeKindIds = selectedKinds(query.kinds);
  const schemeIds = selectedSchemeIds(
    dashboard.portfolios
      .filter((portfolio) => selectedIds.includes(portfolio.id))
      .flatMap((portfolio) => portfolio.investments)
      .filter((investment) => activeKindIds.includes(investment.kind))
      .map((investment) => investment.id),
    query.schemes,
  );
  return <PortfolioLevel dashboard={dashboard} selectedIds={selectedIds} kinds={activeKindIds} selectedSchemeIds={schemeIds} />;
}
