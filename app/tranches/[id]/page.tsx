import { notFound } from "next/navigation";
import { deleteTrancheAction } from "@/app/actions";
import { DeleteControl } from "@/components/delete-control";
import { Crumbs, MetricNote, MetricTiles, PageHeading, investmentTitle, trancheLabel } from "@/components/dashboard";
import { TrancheSheet } from "@/components/holding-tables";
import { formatDate, formatUnits, inr, kindLabel } from "@/lib/format";
import { findTranche, getDashboard } from "@/lib/portfolio";

export default async function TranchePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dashboard = await getDashboard();
  const found = await findTranche(id, dashboard);
  if (!found) notFound();
  const { investment, tranche } = found;
  const lock =
    investment.kind === "fd"
      ? tranche.matured
        ? `Matured ${tranche.maturityDate ? formatDate(tranche.maturityDate) : ""}`.trim()
        : `Matures ${tranche.maturityDate ? formatDate(tranche.maturityDate) : "—"} · ${tranche.daysLeft} days left`
      : tranche.locked
        ? `Locked until ${tranche.lockEnd ? formatDate(tranche.lockEnd) : "—"} · ${tranche.daysLeft} days left`
        : "Lock-in is over. This tranche can be redeemed without an exit load.";
  return (
    <>
      <Crumbs
        items={[
          { href: "/", label: "Overall" },
          { href: `/portfolios/${investment.portfolioId}`, label: investment.portfolioName },
          { href: `/investments/${investment.id}`, label: investmentTitle(investment) },
          { label: trancheLabel(tranche) },
        ]}
      />
      <PageHeading
        action={
          <DeleteControl
            action={deleteTrancheAction}
            label="Delete tranche"
            confirm={`Delete the ${trancheLabel(tranche)} tranche?`}
            fields={{ trancheId: tranche.id }}
          />
        }
        eyebrow={`${kindLabel[investment.kind]} · ${lock}`}
        title={trancheLabel(tranche)}
      />
      <MetricTiles metrics={tranche.metrics} />
      <MetricNote metrics={tranche.metrics} />
      <div className="gw-section-gap">
        <TrancheSheet
          investment={investment}
          tranches={[tranche]}
          title={trancheLabel(tranche)}
          description={lock}
        />
      </div>
      <section className="gw-panel gw-reveal gw-section-gap">
        <div className="gw-panel-title">
          <h2>Redemptions from this tranche</h2>
        </div>
        {tranche.allocations.length ? (
          <div className="gw-sheet-scroll">
            <table className="gw-sheet">
              <thead>
                <tr>
                  <th>Date</th>
                  <th className="is-right">{investment.kind === "fd" ? "Principal" : "Units"}</th>
                  <th className="is-right">Gross</th>
                  <th className="is-right">Exit load</th>
                  <th className="is-right">Net</th>
                </tr>
              </thead>
              <tbody>
                {tranche.allocations.map((allocation, index) => (
                  <tr key={`${allocation.date}-${index}`}>
                    <td>{formatDate(allocation.date)}</td>
                    <td className="is-right">{investment.kind === "fd" ? inr(allocation.units) : formatUnits(allocation.units)}</td>
                    <td className="is-right">{inr(allocation.gross)}</td>
                    <td className="is-right">{inr(allocation.exitLoad)}</td>
                    <td className="is-right">{inr(allocation.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="gw-note">Nothing has been redeemed from this tranche.</p>
        )}
      </section>
    </>
  );
}
