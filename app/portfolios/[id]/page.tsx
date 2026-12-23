import { notFound } from "next/navigation";
import { PortfolioLevel } from "@/components/portfolio-level";
import { getDashboard } from "@/lib/portfolio";
import { selectedKinds, selectedSchemeIds } from "@/lib/selection";

export default async function PortfolioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kinds?: string; schemes?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const dashboard = await getDashboard();
  if (!dashboard.portfolios.some((portfolio) => portfolio.id === id)) notFound();
  const kinds = selectedKinds(query.kinds);
  const selectedIds = [id];
  const schemeIds = selectedSchemeIds(
    dashboard.portfolios
      .find((portfolio) => portfolio.id === id)
      ?.investments.filter((investment) => kinds.includes(investment.kind))
      .map((investment) => investment.id) ?? [],
    query.schemes,
  );
  return <PortfolioLevel dashboard={dashboard} selectedIds={selectedIds} kinds={kinds} selectedSchemeIds={schemeIds} />;
}
