import { Landmark, LineChart, PieChart, WalletCards } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { deleteInvestmentAction, deleteTrancheAction } from "@/app/actions";
import { DeleteControl } from "@/components/delete-control";
import { OverviewInvestmentTable } from "@/components/overview-investment-table";
import { HistoryChartButton } from "@/components/history-chart";
import {
  grossProfitOnFullExit,
  netProfitOnFullExit,
  profitToDate,
  type Metrics,
} from "@/lib/calc";
import { formatDate, formatPrice, formatUnits, inr, kindLabel, monthLabel, multiple, pct, tone } from "@/lib/format";
import type { InvestmentView, PortfolioView, TrancheView } from "@/lib/portfolio";
import type { ActivityItem } from "@/lib/types";

export function PageHeading({
  eyebrow,
  title,
  action,
}: {
  eyebrow: ReactNode;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="gw-view-heading">
      <div>
        <div className="gw-greeting">{eyebrow}</div>
        <h1>{title}</h1>
      </div>
      {action ? <div className="gw-heading-action">{action}</div> : null}
    </div>
  );
}

export function Crumbs({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav className="gw-crumbs" aria-label="Levels">
      {items.map((item, index) => (
        <span key={`${item.label}-${index}`} style={{ display: "contents" }}>
          {index > 0 ? <span aria-hidden="true">/</span> : null}
          {item.href ? <Link href={item.href}>{item.label}</Link> : <span>{item.label}</span>}
        </span>
      ))}
    </nav>
  );
}

export function MetricTiles({ metrics, showPortfolioHistory = false }: { metrics: Metrics; showPortfolioHistory?: boolean }) {
  const profit = profitToDate(metrics);
  const tiles = [
    { label: "Invested", value: inr(metrics.invested) },
    { label: "Current value", value: inr(metrics.currentValue), className: undefined, chart: showPortfolioHistory },
    { label: "MOIC", value: multiple(metrics.moic), className: tone((metrics.moic ?? 1) - 1) },
    { label: "IRR annualized", value: pct(metrics.irrAnnualized), className: tone(metrics.irrAnnualized) },
    { label: "IRR absolute", value: pct(metrics.irrAbsolute), className: tone(metrics.irrAbsolute) },
    { label: "Profit", value: inr(profit), className: tone(profit) },
  ];
  return (
    <div className="gw-metric-grid">
      {tiles.map((tile) => (
        <section className="gw-panel gw-reveal" key={tile.label}>
          <div className="gw-panel-title">
            <span>{tile.label}</span>
          </div>
          <div className="gw-metric-value">
            <strong className={tile.className}>{tile.value}</strong>
            {"chart" in tile && tile.chart ? <HistoryChartButton mode="portfolio" /> : null}
          </div>
        </section>
      ))}
    </div>
  );
}

export function MetricNote({ metrics }: { metrics: Metrics }) {
  return (
    <p className="gw-note">
      XIRR annualized · absolute return over the whole holding · MOIC includes cash already received.
      {metrics.pricedAtCost ? " A holding with no price yet is valued at what you paid." : ""}
    </p>
  );
}

export function ExitPanel({ metrics, title }: { metrics: Metrics; title: string }) {
  const gross = grossProfitOnFullExit(metrics);
  const net = netProfitOnFullExit(metrics);
  return (
    <section className="gw-panel gw-reveal">
      <div className="gw-panel-title">
        <h2>{title}</h2>
      </div>
      <div className="gw-stat-list">
        <div>
          <span>Redeemable now</span>
          <strong>{inr(metrics.redeemableValue)}</strong>
        </div>
        <div>
          <span>Still in lock-in</span>
          <strong>{inr(metrics.lockedValue)}</strong>
        </div>
        <div>
          <span>Exit load if you redeem all of this</span>
          <strong>{inr(metrics.exitLoadIfExitAll)}</strong>
        </div>
        <div>
          <span>Cash already received, net</span>
          <strong>{inr(metrics.realizedNet)}</strong>
        </div>
        <div>
          <span>Gross profit</span>
          <strong className={tone(gross)}>{inr(gross)}</strong>
        </div>
        <div>
          <span>Net profit after exit load</span>
          <strong className={tone(net)}>{inr(net)}</strong>
        </div>
      </div>
    </section>
  );
}

function KindIcon({ kind }: { kind: string }) {
  const Icon = kind === "fd" ? Landmark : kind === "stock" ? LineChart : kind === "etf" ? WalletCards : PieChart;
  return <Icon size={17} strokeWidth={1.7} aria-hidden="true" />;
}

export function investmentTitle(investment: { name: string; ticker: string | null }) {
  return investment.ticker && investment.ticker !== investment.name
    ? `${investment.ticker} · ${investment.name}`
    : investment.name;
}

export function PortfolioTiles({ portfolios }: { portfolios: PortfolioView[] }) {
  if (!portfolios.length) return null;
  return (
    <div className="gw-portfolio-tiles gw-section-gap">
      {[...portfolios].sort((a, b) => a.name.localeCompare(b.name)).map((portfolio) => {
        const profit = profitToDate(portfolio.metrics);
        return (
          <section className="gw-panel gw-reveal gw-portfolio-tile" key={portfolio.id}>
            <div className="gw-panel-title">
              <h2>{portfolio.name}</h2>
            </div>
            <div className="gw-stat-list">
              <div>
                <span>Total investment</span>
                <strong>{inr(portfolio.metrics.invested)}</strong>
              </div>
              <div>
                <span>Current value</span>
                <strong>{inr(portfolio.metrics.currentValue)}</strong>
              </div>
              <div>
                <span>Profit / loss</span>
                <strong className={tone(profit)}>{inr(profit)}</strong>
              </div>
              <div>
                <span>MOIC</span>
                <strong>{multiple(portfolio.metrics.moic)}</strong>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function InvestmentMixChart({ portfolios }: { portfolios: PortfolioView[] }) {
  const kinds = [
    { kind: "mf", label: "Mutual fund", count: portfolios.flatMap((portfolio) => portfolio.investments).filter((investment) => investment.kind === "mf").length },
    { kind: "stock", label: "Stocks", count: portfolios.flatMap((portfolio) => portfolio.investments).filter((investment) => investment.kind === "stock").length },
    { kind: "etf", label: "ETFs", count: portfolios.flatMap((portfolio) => portfolio.investments).filter((investment) => investment.kind === "etf").length },
    { kind: "fd", label: "Fixed deposits", count: portfolios.flatMap((portfolio) => portfolio.investments).filter((investment) => investment.kind === "fd").length },
  ].filter((entry) => entry.count > 0);
  const total = kinds.reduce((sum, entry) => sum + entry.count, 0) || 1;
  const segments = kinds.map((entry, index) => {
    const start = kinds.slice(0, index).reduce((sum, item) => sum + item.count, 0) / total * 100;
    const end = (kinds.slice(0, index + 1).reduce((sum, item) => sum + item.count, 0) / total) * 100;
    return { ...entry, start, end };
  });
  const gradient = segments.map((segment) => `${kindColor(segment.kind)} ${segment.start}% ${segment.end}%`).join(", ");

  return (
    <section className="gw-panel gw-reveal">
      <div className="gw-panel-title">
        <h2>Investment mix</h2>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
        <div
          aria-label="Investment mix chart"
          style={{
            width: 120,
            height: 120,
            borderRadius: "50%",
            background: `conic-gradient(${gradient})`,
            position: "relative",
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06)",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 26,
              background: "rgba(10,14,24,0.84)",
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              fontWeight: 700,
            }}
          >
            {Math.round((kinds[0]?.count ?? 0) / total * 100) || 0}%
          </div>
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {segments.map((segment) => (
            <div key={segment.kind} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: 999, background: kindColor(segment.kind), display: "inline-block" }} />
              <span>{segment.label}</span>
              <strong>{segment.count}</strong>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function kindColor(kind: string) {
  return {
    mf: "#7dd3fc",
    stock: "#a78bfa",
    etf: "#34d399",
    fd: "#fbbf24",
  }[kind as keyof typeof kindColors] ?? "#94a3b8";
}

const kindColors = {
  mf: "#7dd3fc",
  stock: "#a78bfa",
  etf: "#34d399",
  fd: "#fbbf24",
} as const;

export function PortfolioList({ portfolios }: { portfolios: PortfolioView[] }) {
  if (!portfolios.length) {
    return (
      <div className="gw-empty">
        <WalletCards size={23} aria-hidden="true" />
        <h3>No portfolios yet</h3>
        <p>Name one, then add a mutual fund, stock, ETF, or fixed deposit.</p>
      </div>
    );
  }
  return (
    <div className="gw-transactions">
      {[...portfolios].sort((a, b) => a.name.localeCompare(b.name)).map((portfolio, index) => (
        <Link className="gw-transaction gw-link-row" href={`/portfolios/${portfolio.id}`} key={portfolio.id}>
          <span className="gw-rank">{index + 1}</span>
          <span className="gw-transaction-icon">
            <WalletCards size={17} aria-hidden="true" />
          </span>
          <span className="gw-transaction-name">
            <strong>
              {portfolio.name}
            </strong>
            <span>
              {portfolio.investments.length} investment{portfolio.investments.length === 1 ? "" : "s"} · Invested{" "}
              {inr(portfolio.metrics.invested)} · MOIC {multiple(portfolio.metrics.moic)}
            </span>
          </span>
          <strong className={tone(portfolio.metrics.irrAnnualized)}>{pct(portfolio.metrics.irrAnnualized)}</strong>
        </Link>
      ))}
    </div>
  );
}

export function InvestmentList({
  investments,
  empty = "Nothing in this portfolio yet",
  showPortfolio = false,
}: {
  investments: InvestmentView[];
  empty?: string;
  showPortfolio?: boolean;
}) {
  if (!investments.length) {
    return (
      <div className="gw-empty">
        <PieChart size={23} aria-hidden="true" />
        <h3>{empty}</h3>
        <p>Add a mutual fund, stock, ETF, or fixed deposit.</p>
      </div>
    );
  }
  return (
    <div className="gw-transactions">
      {[...investments].sort((a, b) => a.name.localeCompare(b.name)).map((investment, index) => (
        <div className="gw-row-with-action" key={investment.id}>
          <Link className="gw-transaction gw-link-row" href={`/investments/${investment.id}`}>
            <span className="gw-rank">{index + 1}</span>
            <span className="gw-transaction-icon">
              <KindIcon kind={investment.kind} />
            </span>
            <span className="gw-transaction-name">
              <strong>
                {investmentTitle(investment)}
              </strong>
              <span>
                {showPortfolio ? `${investment.portfolioName} · ` : ""}
                {kindLabel[investment.kind]} · {investment.tranches.length}{" "}
                {investment.tranches.length === 1 ? "tranche" : "tranches"} · {inr(investment.metrics.currentValue)} · MOIC{" "}
                {multiple(investment.metrics.moic)}
              </span>
            </span>
            <strong className={tone(investment.metrics.irrAnnualized)}>{pct(investment.metrics.irrAnnualized)}</strong>
          </Link>
          <DeleteControl
            action={deleteInvestmentAction}
            label={investment.kind === "fd" ? "Delete FD" : "Delete"}
            confirm={`Permanently delete ${investmentTitle(investment)}, including every holding, redemption, valuation, integration, and activity record for it in all portfolios?`}
            fields={{ investmentId: investment.id }}
          />
        </div>
      ))}
    </div>
  );
}

export function trancheLabel(tranche: TrancheView) {
  return `Tranche · ${formatDate(tranche.startDate)}`;
}

export function TrancheList({ tranches }: { tranches: TrancheView[] }) {
  if (!tranches.length) return <p className="gw-note">No tranches yet.</p>;
  return (
    <div className="gw-transactions">
      {tranches.map((tranche) => (
        <div className="gw-row-with-action" key={tranche.id}>
          <Link className="gw-transaction gw-link-row" href={`/tranches/${tranche.id}`}>
            <span className="gw-transaction-icon">
              <WalletCards size={17} aria-hidden="true" />
            </span>
            <span className="gw-transaction-name">
              <strong>{formatDate(tranche.startDate)}</strong>
              <span>
                {inr(tranche.amount)}
                {tranche.units !== null && tranche.buyPrice !== null
                  ? ` · ${formatUnits(tranche.units)} at ₹${formatPrice(tranche.buyPrice)}`
                  : ""}
                {tranche.annualRatePct !== null ? ` · ${tranche.annualRatePct}%` : ""}
                {tranche.maturityDate ? ` · matures ${formatDate(tranche.maturityDate)}` : ""}
                {" · "}
                {tranche.locked ? `${tranche.daysLeft} days of lock-in left` : tranche.matured ? "Matured" : "Redeemable"}
              </span>
            </span>
            <strong className={tone(tranche.metrics.irrAnnualized)}>{pct(tranche.metrics.irrAnnualized)}</strong>
          </Link>
          <DeleteControl
            action={deleteTrancheAction}
            label="Delete"
            confirm={`Delete the ${formatDate(tranche.startDate)} tranche?`}
            fields={{ trancheId: tranche.id }}
          />
        </div>
      ))}
    </div>
  );
}

export function ActivityRows({ items }: { items: ActivityItem[] }) {
  if (!items.length) {
    return (
      <div className="gw-empty">
        <h3>No activity yet</h3>
        <p>Investments, tranches, prices, redemptions, and maturities will be listed here.</p>
      </div>
    );
  }
  return (
    <div className="gw-transactions">
      {items.map((item) => (
        <div className="gw-transaction" key={item.id}>
          <span className={`gw-transaction-icon ${item.amountOut ? "" : "is-income"}`}>
            <WalletCards size={17} aria-hidden="true" />
          </span>
          <span className="gw-transaction-name">
            <strong>{item.summary}</strong>
            <span>{formatDate(item.occurredOn)}</span>
          </span>
          <strong className={item.amountOut ? undefined : item.amountIn ? "gw-positive" : undefined}>
            {item.amountIn ? `+${inr(item.amountIn)}` : item.amountOut ? `−${inr(item.amountOut)}` : "—"}
          </strong>
        </div>
      ))}
    </div>
  );
}

export function cashFlowPoints(items: ActivityItem[]) {
  const buckets = new Map<string, { income: number; expenses: number }>();
  for (const item of items) {
    const key = item.occurredOn.slice(0, 7);
    const bucket = buckets.get(key) ?? { income: 0, expenses: 0 };
    if (item.amountIn) bucket.income += item.amountIn;
    if (item.amountOut) bucket.expenses += item.amountOut;
    buckets.set(key, bucket);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({ label: monthLabel(key), ...value }));
}

export function FlowChart({ points }: { points: { label: string; income: number; expenses: number }[] }) {
  if (!points.length) {
    return (
      <div className="gw-empty gw-chart-empty">
        <h3>No cash flow yet</h3>
        <p>Money in is new investment. Money out is redemption proceeds.</p>
      </div>
    );
  }
  const max = Math.max(1, ...points.flatMap((point) => [point.income, point.expenses]));
  return (
    <div className="gw-bars" aria-label="Money in and money out by month">
      {points.map((point) => (
        <div key={point.label}>
          <div className="gw-bar-col">
            <i style={{ height: `${(point.income / max) * 100}%` }} title={`In ${inr(point.income)}`} />
            <i style={{ height: `${(point.expenses / max) * 100}%` }} title={`Out ${inr(point.expenses)}`} />
          </div>
          <span>{point.label}</span>
        </div>
      ))}
    </div>
  );
}
