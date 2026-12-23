import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteInvestmentAction } from "@/app/actions";
import { DeleteControl } from "@/components/delete-control";
import { AddTrancheForm, MoveInvestmentForm, RedeemForm, ValuationForm } from "@/components/forms";
import { Crumbs, MetricNote, MetricTiles, PageHeading, investmentTitle } from "@/components/dashboard";
import { SchemeTable, TrancheSheet } from "@/components/holding-tables";
import { formatDate, formatPrice, kindLabel } from "@/lib/format";
import { findInvestment, getDashboard } from "@/lib/portfolio";

export default async function InvestmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dashboard = await getDashboard();
  const investment = await findInvestment(id, dashboard);
  if (!investment) notFound();
  const breakEven =
    investment.kind === "fd" || investment.breakEvenPrice === null
      ? null
      : `Break-even price: ₹${formatPrice(investment.breakEvenPrice)}.`;
  const price =
    investment.kind === "fd"
      ? "Interest compounds quarterly. There is no NAV."
      : investment.price !== null && investment.priceDate
        ? `Latest price ₹${formatPrice(investment.price)} on ${formatDate(investment.priceDate)}.`
        : "No price yet, so open tranches are valued at cost.";
  return (
    <>
      <Crumbs
        items={[
          { href: "/", label: "Overall" },
          { href: `/portfolios/${investment.portfolioId}`, label: investment.portfolioName },
          { label: investmentTitle(investment) },
        ]}
      />
      <PageHeading
        action={
          <span className="gw-inline-actions">
            <Link className="gw-button" href={`/investments/${investment.id}/export`}>
              Export CSV
            </Link>
            <DeleteControl
              action={deleteInvestmentAction}
              label={investment.kind === "fd" ? "Delete fixed deposit" : "Delete investment"}
              confirm={`Permanently delete ${investmentTitle(investment)}, including every holding, redemption, valuation, integration, and activity record for it in all portfolios?`}
              fields={{ investmentId: investment.id }}
            />
          </span>
        }
        eyebrow={
          investment.kind === "fd"
            ? "Fixed deposit · interest compounds quarterly"
            : `${kindLabel[investment.kind]} · exit load ${investment.exitRatePct}% · lock-in ${investment.lockinDays} days`
        }
        title={investmentTitle(investment)}
      />
      <MoveInvestmentForm
        investmentId={investment.id}
        portfolios={dashboard.portfolios.map((item) => ({ id: item.id, name: item.name }))}
        portfolioId={investment.portfolioId}
      />
      <p className="gw-note">{price}{breakEven ? ` ${breakEven}` : ""}</p>
      <MetricTiles metrics={investment.metrics} />
      <MetricNote metrics={investment.metrics} />
      <div className="gw-section-gap">
        <SchemeTable
          investments={[investment]}
          portfolios={dashboard.portfolios.map((item) => ({ id: item.id, name: item.name }))}
          today={dashboard.today}
          title={investmentTitle(investment)}
          description="Scheme summary"
          stayOnDelete={false}
        />
      </div>
      <div className="gw-section-gap">
        <TrancheSheet investment={investment} description="Each purchase, with what you can redeem today" />
      </div>
      <div className="gw-two-col gw-section-gap">
        <AddTrancheForm
          investmentId={investment.id}
          kind={investment.kind}
          today={dashboard.today}
          portfolioId={investment.portfolioId}
          portfolios={dashboard.portfolios.map((item) => ({ id: item.id, name: item.name }))}
        />
        {investment.kind === "fd" ? (
          <RedeemForm
            investmentId={investment.id}
            kind={investment.kind}
            today={dashboard.today}
            exitRatePct={investment.exitRatePct}
            defaultNav={null}
            holdings={[]}
            fdHoldings={investment.fdHoldings}
            redemptions={investment.redemptionLots}
          />
        ) : (
          <ValuationForm investmentId={investment.id} today={dashboard.today} />
        )}
      </div>
      {investment.kind === "fd" ? null : (
        <div className="gw-section-gap">
          <RedeemForm
            investmentId={investment.id}
            kind={investment.kind}
            today={dashboard.today}
            exitRatePct={investment.exitRatePct}
            defaultNav={investment.price}
            holdings={investment.securityHoldings}
            fdHoldings={[]}
            redemptions={investment.redemptionLots}
          />
        </div>
      )}
    </>
  );
}
