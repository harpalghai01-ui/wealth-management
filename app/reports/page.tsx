import { Landmark, LineChart, PieChart, WalletCards } from "lucide-react";
import { Crumbs, FlowChart, PageHeading, cashFlowPoints } from "@/components/dashboard";
import { SchemeTable } from "@/components/holding-tables";
import { PortfolioSwitcher } from "@/components/portfolio-switcher";
import { inr, kindLabel } from "@/lib/format";
import { getDashboard, type PortfolioView } from "@/lib/portfolio";
import { selectedPortfolioIds } from "@/lib/selection";
import type { ActivityItem } from "@/lib/types";

const order = ["mf", "stock", "etf", "fd"] as const;

function cashTotals(items: ActivityItem[]) {
  return items.reduce(
    (totals, item) => ({
      income: totals.income + (item.amountIn ?? 0),
      expenses: totals.expenses + (item.amountOut ?? 0),
    }),
    { income: 0, expenses: 0 },
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const query = await searchParams;
  const dashboard = await getDashboard();
  const selectedIds = selectedPortfolioIds(
    dashboard.portfolios.map((portfolio) => portfolio.id),
    query.ids,
  );
  const selected = dashboard.portfolios.filter((portfolio) => selectedIds.includes(portfolio.id));
  const selectedSet = new Set(selected.map((portfolio) => portfolio.id));
  const activity = dashboard.activity.filter((item) => item.portfolioId && selectedSet.has(item.portfolioId));
  const investments = selected.flatMap((portfolio) => portfolio.investments);
  const total = selected.reduce((sum, portfolio) => sum + portfolio.metrics.currentValue, 0);
  const totals = cashTotals(activity);
  const byKind = order.map((kind) => ({
    kind,
    value: investments
      .filter((investment) => investment.kind === kind)
      .reduce((sum, investment) => sum + investment.metrics.currentValue, 0),
  }));
  const scope =
    selected.length === 0
      ? "Select a portfolio"
      : selected.length === dashboard.portfolios.length && dashboard.portfolios.length > 1
        ? "All portfolios"
        : selected.length === 1
          ? selected[0].name
          : `${selected.length} portfolios`;
  return (
    <>
      <Crumbs items={[{ href: "/", label: "Overall" }, { label: "Reports" }]} />
      <PageHeading eyebrow={`${scope} · where the money sits, and what has moved.`} title="Reports" />
      <section className="gw-panel gw-reveal" style={{ marginBottom: 16 }}>
        <div className="gw-panel-title">
          <h2>Show</h2>
          <span>
            {selected.length} of {dashboard.portfolios.length}
          </span>
        </div>
        <PortfolioSwitcher
          portfolios={dashboard.portfolios.map((portfolio) => ({ id: portfolio.id, name: portfolio.name }))}
          selectedIds={selectedIds}
          basePath="/reports"
          allowDelete={false}
        />
      </section>
      <div className="gw-report-stats">
        <section className="gw-panel gw-reveal">
          <div className="gw-panel-title">
            <span>Money in</span>
          </div>
          <strong>{inr(totals.income)}</strong>
          <span>New investments</span>
        </section>
        <section className="gw-panel gw-reveal">
          <div className="gw-panel-title">
            <span>Money out</span>
          </div>
          <strong>{inr(totals.expenses)}</strong>
          <span>Net redemption proceeds</span>
        </section>
        <section className="gw-panel gw-reveal">
          <div className="gw-panel-title">
            <span>Still invested</span>
          </div>
          <strong>{inr(total)}</strong>
          <span>Current value</span>
        </section>
      </div>
      <PortfolioBreakdown portfolios={selected} total={total} activity={activity} />
      <div className="gw-reports-grid">
        <section className="gw-panel gw-reveal">
          <div className="gw-panel-title">
            <h2>Money in and out</h2>
          </div>
          <div className="gw-chart-legend">
            <span>
              <i />
              Money in
            </span>
            <span>
              <i />
              Money out
            </span>
          </div>
          <FlowChart points={cashFlowPoints(activity)} />
        </section>
        <section className="gw-panel gw-reveal">
          <div className="gw-panel-title">
            <h2>By type</h2>
            <span>Current value</span>
          </div>
          <div className="gw-category-list">
            {byKind.map((row) => {
              const Icon = row.kind === "fd" ? Landmark : row.kind === "stock" ? LineChart : row.kind === "etf" ? WalletCards : PieChart;
              return (
                <div key={row.kind}>
                  <div>
                    <Icon size={14} aria-hidden="true" />
                    <span>{kindLabel[row.kind]}</span>
                    <strong>{inr(row.value)}</strong>
                  </div>
                  <span className="gw-category-track">
                    <i style={{ width: `${total ? (row.value / total) * 100 : 0}%` }} />
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      {selected.length ? (
        selected.map((portfolio) => (
          <div className="gw-section-gap" key={portfolio.id}>
            <SchemeTable
              investments={portfolio.investments}
              portfolios={dashboard.portfolios.map((item) => ({ id: item.id, name: item.name }))}
              today={dashboard.today}
              title={portfolio.name}
              description={`Current value ${inr(portfolio.metrics.currentValue)}`}
            />
          </div>
        ))
      ) : (
        <p className="gw-note">Select at least one portfolio. Use All to bring every portfolio back.</p>
      )}
    </>
  );
}

function PortfolioBreakdown({
  portfolios,
  total,
  activity,
}: {
  portfolios: PortfolioView[];
  total: number;
  activity: ActivityItem[];
}) {
  return (
    <section className="gw-panel gw-reveal gw-section-gap">
      <div className="gw-panel-title">
        <h2>By portfolio</h2>
        <span>Current value</span>
      </div>
      {portfolios.length ? (
        <div className="gw-category-list">
          {portfolios.map((portfolio) => {
            const flows = cashTotals(activity.filter((item) => item.portfolioId === portfolio.id));
            return (
              <div key={portfolio.id}>
                <div>
                  <span>{portfolio.name}</span>
                  <strong>{inr(portfolio.metrics.currentValue)}</strong>
                </div>
                <span className="gw-category-track">
                  <i style={{ width: `${total ? (portfolio.metrics.currentValue / total) * 100 : 0}%` }} />
                </span>
                <p className="gw-note">
                  In {inr(flows.income)} · Out {inr(flows.expenses)} · {portfolio.investments.length}{" "}
                  {portfolio.investments.length === 1 ? "investment" : "investments"}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="gw-note">No portfolio is selected.</p>
      )}
    </section>
  );
}
