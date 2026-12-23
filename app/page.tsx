import Link from "next/link";
import {
  Crumbs,
  MetricNote,
  MetricTiles,
  PageHeading,
} from "@/components/dashboard";
import { OverviewInvestmentTable } from "@/components/overview-investment-table";
import { getDashboard } from "@/lib/portfolio";

export default async function OverviewPage() {
  const dashboard = await getDashboard();
  return (
    <>
      <Crumbs items={[{ label: "Overall" }]} />
      <PageHeading
        eyebrow="Everything you hold."
        title="Overview"
        action={
          <Link className="gw-button" href="/portfolios">
            All portfolios
          </Link>
        }
      />
      <MetricTiles metrics={dashboard.metrics} showPortfolioHistory />
      <MetricNote metrics={dashboard.metrics} />
      <OverviewInvestmentTable investments={dashboard.investments} />
    </>
  );
}
