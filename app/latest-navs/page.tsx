import { Crumbs, PageHeading } from "@/components/dashboard";
import { LatestNavsTable } from "@/components/latest-navs-table";
import { getDashboard } from "@/lib/portfolio";

export default async function LatestNavsPage() {
  const dashboard = await getDashboard();
  const investments = dashboard.investments
    .filter((investment) => investment.kind !== "fd")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((investment) => ({
      id: investment.id,
      name: investment.ticker && investment.ticker !== investment.name
        ? `${investment.ticker} · ${investment.name}`
        : investment.name,
      kind: investment.kind,
      nav: investment.price,
      date: investment.priceDate,
      source: investment.priceSource,
    }));

  return (
    <>
      <Crumbs items={[{ href: "/", label: "Overall" }, { label: "Latest NAVs" }]} />
      <PageHeading
        eyebrow="The NAV used throughout your portfolio calculations."
        title="Latest NAVs"
      />
      <p className="gw-note">
        Connected sources refresh when available. You can enter a NAV manually; it applies from today and remains active
        until a newer dated NAV is available. Fixed deposits are excluded because they accrue interest instead of using NAV.
      </p>
      <LatestNavsTable investments={investments} />
    </>
  );
}
