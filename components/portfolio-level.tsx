import Link from "next/link";
import { Crumbs, ExitPanel, MetricNote, MetricTiles, PageHeading } from "@/components/dashboard";
import { SchemeTable } from "@/components/holding-tables";
import { KindFilter, PortfolioFilter, SchemeFilter } from "@/components/portfolio-filter";
import { combineMetrics, comparePerformance } from "@/lib/calc";
import type { Dashboard } from "@/lib/portfolio";
import type { Kind } from "@/lib/types";
import { portfolioExportHref } from "@/lib/selection";

export function PortfolioLevel({
  dashboard,
  selectedIds,
  kinds,
  selectedSchemeIds,
}: {
  dashboard: Dashboard;
  selectedIds: string[];
  kinds: Kind[];
  selectedSchemeIds: string[];
}) {
  const selected = dashboard.portfolios.filter((portfolio) => selectedIds.includes(portfolio.id));
  const allSchemeIds = selected
    .flatMap((portfolio) => portfolio.investments)
    .filter((investment) => kinds.includes(investment.kind))
    .map((investment) => investment.id);
  const activeSchemeIds = selectedSchemeIds.length ? selectedSchemeIds : allSchemeIds;
  const investments = selected
    .flatMap((portfolio) => portfolio.investments)
    .filter((investment) => kinds.includes(investment.kind) && activeSchemeIds.includes(investment.id))
    .sort(comparePerformance);
  const metrics = combineMetrics(investments.map((investment) => investment.metrics));
  const title =
    selected.length === 1
      ? selected[0].name
      : selected.length === dashboard.portfolios.length && dashboard.portfolios.length > 1
        ? "All portfolios"
        : selected.length > 1
          ? `${selected.length} portfolios`
          : "Portfolios";
  const exportHref = portfolioExportHref(
    dashboard.portfolios.map((portfolio) => portfolio.id),
    selectedIds,
    kinds,
    activeSchemeIds,
  );
  return (
    <>
      <Crumbs items={[{ href: "/", label: "Overall" }, { label: title }]} />
      <PageHeading
        eyebrow="Level 2 · choose one portfolio, several, or all."
        title={title}
        action={
          <Link className="gw-button" href={exportHref.replace("/portfolios", "/portfolios/export")}>
            Export CSV
          </Link>
        }
      />
      <div className="gw-filter-row">
        <PortfolioFilter
          portfolios={dashboard.portfolios.map((portfolio) => ({ id: portfolio.id, name: portfolio.name }))}
          selectedIds={selectedIds}
          kinds={kinds}
        />
        <KindFilter
          portfolios={dashboard.portfolios.map((portfolio) => ({ id: portfolio.id, name: portfolio.name }))}
          selectedIds={selectedIds}
          kinds={kinds}
        />
        <SchemeFilter
          portfolios={dashboard.portfolios.map((portfolio) => ({ id: portfolio.id, name: portfolio.name }))}
          investments={selected
            .flatMap((portfolio) => portfolio.investments)
            .filter((investment) => kinds.includes(investment.kind))
            .map((investment) => ({ id: investment.id, name: investment.ticker && investment.ticker !== investment.name ? `${investment.ticker} · ${investment.name}` : investment.name }))}
          selectedIds={selectedIds}
          kinds={kinds}
          selectedSchemeIds={activeSchemeIds}
        />
      </div>
      <MetricTiles metrics={metrics} />
      <MetricNote metrics={metrics} />
      <div className="gw-section-gap">
        <SchemeTable
          investments={investments}
          portfolios={dashboard.portfolios.map((portfolio) => ({ id: portfolio.id, name: portfolio.name }))}
          today={dashboard.today}
          showAdd={selected.length > 0}
          showTotals
          description={
            selected.length > 1 ? "Schemes across the selected portfolios, best annualized IRR first" : "Best annualized IRR first"
          }
        />
      </div>
      <div className="gw-section-gap">
        <ExitPanel
          metrics={metrics}
          title={selected.length === 1 ? "If you redeemed this portfolio today" : "If you redeemed the selected portfolios today"}
        />
      </div>
      {selected.length ? null : <p className="gw-note">Select at least one portfolio from the filter.</p>}
      {selected.length && !kinds.length ? <p className="gw-note">Select at least one investment type from the filter.</p> : null}
      {selected.length && !allSchemeIds.length ? <p className="gw-note">No schemes match the current portfolio and type filters.</p> : null}
    </>
  );
}
