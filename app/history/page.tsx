import Link from "next/link";
import { Crumbs, PageHeading } from "@/components/dashboard";
import { HistorySearch } from "@/components/history-search";
import { getDashboard } from "@/lib/portfolio";

export default async function HistoryPage() {
  const dashboard = await getDashboard();
  return (
    <>
      <Crumbs items={[{ href: "/", label: "Overall" }, { label: "History" }]} />
      <PageHeading
        eyebrow="Every amount that enters or leaves a portfolio."
        title="History"
        action={
          <Link className="gw-button" href="/history/export">
            Export CSV
          </Link>
        }
      />
      <HistorySearch items={dashboard.activity} />
    </>
  );
}
