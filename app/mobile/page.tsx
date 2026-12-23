import { MetricNote, MetricTiles } from "@/components/dashboard";
import { OverviewInvestmentTable } from "@/components/overview-investment-table";
import { getDashboard } from "@/lib/portfolio";

export default async function MobileOverviewPage() {
  const dashboard = await getDashboard();
  return (
    <div className="gw-root gw-ledger gw-mobile-overview" data-theme="system">
      <main>
        <header className="gw-mobile-heading">
          <h1>Portfolio Overview</h1>
          <p>Read-only view · Updated {dashboard.today}</p>
        </header>
        <MetricTiles metrics={dashboard.metrics} showPortfolioHistory />
        <MetricNote metrics={dashboard.metrics} />
        <section className="gw-section-gap">
          <OverviewInvestmentTable investments={dashboard.investments} readOnly />
        </section>
      </main>
    </div>
  );
}
