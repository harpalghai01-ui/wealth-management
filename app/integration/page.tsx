import { Crumbs, PageHeading } from "@/components/dashboard";
import { IntegrationForm } from "@/components/forms";
import { YahooIntegrationTable } from "@/components/yahoo-integration-table";
import { loadState } from "@/lib/db";
import { getDashboard } from "@/lib/portfolio";

export default async function IntegrationPage() {
  const dashboard = await getDashboard();
  const state = loadState();
  const urls = Object.fromEntries(state.navIntegrations.map((row) => [row.investmentId, row.url]));
  const investments = dashboard.investments
    .filter((investment) => investment.kind === "mf")
    .sort((a, b) => a.name.localeCompare(b.name) || a.portfolioName.localeCompare(b.portfolioName));
  const yahooInvestments: {
    id: string;
    name: string;
    ticker: string | null;
    kind: "stock" | "etf";
    price: number | null;
    priceDate: string | null;
  }[] = dashboard.investments
    .filter((investment) => investment.kind === "stock" || investment.kind === "etf")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((investment) => ({
      id: investment.id,
      name: investment.name,
      ticker: investment.ticker,
      kind: investment.kind === "stock" ? "stock" : "etf",
      price: investment.price,
      priceDate: investment.priceDate,
    }));
  const latestNavs = Object.fromEntries(
    investments.map((investment) => [
      investment.id,
      investment.price !== null && investment.priceDate
        ? { nav: investment.price, date: investment.priceDate }
        : null,
    ]),
  );

  return (
    <>
      <Crumbs items={[{ href: "/", label: "Overall" }, { label: "Integration" }]} />
      <PageHeading
        eyebrow="Keep scheme prices fresh from public NAV APIs."
        title="Integration"
      />
      <p className="gw-note">
        Mutual fund integrations provide daily NAV history. Stocks and ETFs use Yahoo Finance daily closing data. Use the chart icons to inspect historical investment and portfolio values.
      </p>
      <IntegrationForm
        investments={investments.map((investment) => ({
          id: investment.id,
          name: investment.name,
          ticker: investment.ticker,
          kind: investment.kind,
        }))}
        urls={urls}
        latestNavs={latestNavs}
      />
      <YahooIntegrationTable investments={yahooInvestments} />
    </>
  );
}
