import { cache } from "react";
import { combineMetrics, comparePerformance, fdPosition, securityPosition, todayISO } from "./calc";
import type { Metrics } from "./calc";
import {
  loadState,
  resolveInvestmentId,
  syncLatestNavIntegrations,
  syncMaturities,
  syncYahooMarketPrices,
} from "./db";
import type { ActivityItem, Kind } from "./types";

export type TrancheView = {
  id: string;
  investmentId: string;
  portfolioId: string;
  portfolioName: string;
  startDate: string;
  amount: number;
  units: number | null;
  buyPrice: number | null;
  remainingUnits: number | null;
  remainingPrincipal: number | null;
  maturityDate: string | null;
  annualRatePct: number | null;
  lockEnd: string | null;
  daysLeft: number;
  locked: boolean;
  matured: boolean;
  metrics: Metrics;
  allocations: { date: string; units: number; gross: number; exitLoad: number; net: number }[];
};

export type InvestmentView = {
  id: string;
  portfolioId: string;
  portfolioName: string;
  kind: Kind;
  name: string;
  ticker: string | null;
  exitRatePct: number;
  lockinDays: number;
  marked: boolean;
  price: number | null;
  priceDate: string | null;
  priceSource: "manual" | "integration" | "yahoo" | "existing" | null;
  breakEvenPrice: number | null;
  tranches: TrancheView[];
  metrics: Metrics;
  securityHoldings: { id: string; startDate: string; units: number; lockEnd: string }[];
  fdHoldings: { id: string; startDate: string; principal: number; annualRatePct: number; maturityDate: string }[];
  redemptionLots: { trancheId: string; date: string; units: number }[];
};

export type PortfolioView = {
  id: string;
  name: string;
  investments: InvestmentView[];
  metrics: Metrics;
};

export type Dashboard = {
  today: string;
  portfolios: PortfolioView[];
  investments: InvestmentView[];
  metrics: Metrics;
  activity: ActivityItem[];
};

export const getDashboard = cache(async function getDashboard(today = todayISO()): Promise<Dashboard> {
  syncMaturities(today);
  await syncLatestNavIntegrations();
  await syncYahooMarketPrices();
  const state = loadState();
  const portfolios = state.portfolios.map((portfolio) => {
    const investments = state.investments
      .filter((investment) => state.tranches.some((tranche) => tranche.investmentId === investment.id && tranche.portfolioId === portfolio.id))
      .map((investment) => buildInvestment(investment, portfolio.name, state, today, portfolio.id))
      .sort(comparePerformance);
    return {
      id: portfolio.id,
      name: portfolio.name,
      investments,
      metrics: combineMetrics(investments.map((investment) => investment.metrics)),
    };
  });
  portfolios.sort(comparePerformance);
  const investments = state.investments
    .map((investment) => {
      const portfolioName = state.portfolios.find((portfolio) => portfolio.id === investment.portfolioId)?.name ?? "";
      return buildInvestment(investment, portfolioName, state, today);
    })
    .sort(comparePerformance);
  return {
    today,
    portfolios,
    investments,
    metrics: combineMetrics(portfolios.map((portfolio) => portfolio.metrics)),
    activity: state.activity,
  };
});

export async function recentActivity(limit = 5): Promise<ActivityItem[]> {
  const dashboard = await getDashboard();
  return dashboard.activity.slice(0, limit);
}

function buildInvestment(
  investment: ReturnType<typeof loadState>["investments"][number],
  portfolioName: string,
  state: ReturnType<typeof loadState>,
  today: string,
  portfolioId?: string,
): InvestmentView {
  const marks = state.valuations
    .filter((valuation) => valuation.investmentId === investment.id && valuation.asOf <= today)
    .sort((a, b) => b.asOf.localeCompare(a.asOf) || b.createdAt.localeCompare(a.createdAt));
  const mark = marks[0] ?? null;
  const tranches = state.tranches
    .filter((tranche) => tranche.investmentId === investment.id && (!portfolioId || tranche.portfolioId === portfolioId))
    .map((tranche) => {
      const tranchePortfolioName = state.portfolios.find((portfolio) => portfolio.id === tranche.portfolioId)?.name ?? "";
      const allocations = state.allocations
        .filter((allocation) => allocation.trancheId === tranche.id)
        .map((allocation) => ({
          date: allocation.redeemedOn,
          units: allocation.units,
          gross: allocation.gross,
          exitLoad: allocation.exitLoad,
          net: allocation.net,
        }));
      if (investment.kind === "fd") {
        const position = fdPosition({
          startDate: tranche.startDate,
          principal: tranche.amount,
          annualRatePct: tranche.annualRatePct ?? 0,
          maturityDate: tranche.maturityDate ?? tranche.startDate,
          allocations,
          today,
        });
        return {
          id: tranche.id,
          investmentId: investment.id,
          portfolioId: tranche.portfolioId,
          portfolioName: tranchePortfolioName,
          startDate: tranche.startDate,
          amount: tranche.amount,
          units: null,
          buyPrice: null,
          remainingUnits: null,
          remainingPrincipal: position.remainingPrincipal,
          maturityDate: tranche.maturityDate,
          annualRatePct: tranche.annualRatePct,
          lockEnd: null,
          daysLeft: Math.max(0, position.daysToMaturity),
          locked: false,
          matured: position.matured,
          metrics: position.metrics,
          allocations,
        } satisfies TrancheView;
      }
      const position = securityPosition({
        startDate: tranche.startDate,
        amount: tranche.amount,
        units: tranche.units ?? 0,
        buyPrice: tranche.buyPrice ?? 0,
        allocations,
        exitRatePct: investment.exitRatePct,
        lockinDays: investment.lockinDays,
        markPrice: mark?.price ?? null,
        markDate: mark?.asOf ?? null,
        today,
      });
      return {
        id: tranche.id,
        investmentId: investment.id,
        portfolioId: tranche.portfolioId,
        portfolioName: tranchePortfolioName,
        startDate: tranche.startDate,
        amount: tranche.amount,
        units: tranche.units,
        buyPrice: tranche.buyPrice,
        remainingUnits: position.remainingUnits,
        remainingPrincipal: null,
        maturityDate: null,
        annualRatePct: null,
        lockEnd: position.lockEnd,
        daysLeft: position.daysLeft,
        locked: position.locked,
        matured: false,
        metrics: position.metrics,
        allocations,
      } satisfies TrancheView;
    });
  const metrics = combineMetrics(tranches.map((tranche) => tranche.metrics));
  const remainingUnits = tranches.reduce((sum, tranche) => sum + (tranche.remainingUnits ?? 0), 0);
  const breakEvenPrice =
    investment.kind === "fd" || remainingUnits <= 0
      ? null
      : Math.max(0, (metrics.invested + metrics.realizedInvested - metrics.realizedNet) / remainingUnits);
  return {
    id: investment.id,
    portfolioId: portfolioId ?? investment.portfolioId,
    portfolioName,
    kind: investment.kind,
    name: investment.name,
    ticker: investment.ticker,
    exitRatePct: investment.exitRatePct,
    lockinDays: investment.lockinDays,
    marked: investment.marked,
    price: mark?.price ?? null,
    priceDate: mark?.asOf ?? null,
    priceSource: mark?.source ?? null,
    breakEvenPrice,
    tranches,
    metrics,
    securityHoldings: tranches
      .filter((tranche) => tranche.units !== null && tranche.lockEnd)
      .map((tranche) => ({
        id: tranche.id,
        startDate: tranche.startDate,
        units: tranche.units ?? 0,
        lockEnd: tranche.lockEnd ?? tranche.startDate,
      })),
    fdHoldings: tranches
      .filter((tranche) => tranche.maturityDate && tranche.annualRatePct !== null)
      .map((tranche) => ({
        id: tranche.id,
        startDate: tranche.startDate,
        principal: tranche.amount,
        annualRatePct: tranche.annualRatePct ?? 0,
        maturityDate: tranche.maturityDate ?? tranche.startDate,
      })),
    redemptionLots: state.allocations
      .filter((allocation) => tranches.some((tranche) => tranche.id === allocation.trancheId))
      .map((allocation) => ({
        trancheId: allocation.trancheId,
        date: allocation.redeemedOn,
        units: allocation.units,
      })),
  };
}

export async function findPortfolio(id: string, dashboard?: Promise<Dashboard> | Dashboard) {
  const resolvedDashboard = dashboard ? await dashboard : await getDashboard();
  return resolvedDashboard.portfolios.find((portfolio) => portfolio.id === id) ?? null;
}

export async function findInvestment(id: string, dashboard?: Promise<Dashboard> | Dashboard) {
  const resolvedDashboard = dashboard ? await dashboard : await getDashboard();
  const canonicalId = resolveInvestmentId(id);
  return resolvedDashboard.investments.find((investment) => investment.id === canonicalId) ?? null;
}

export async function findTranche(id: string, dashboard?: Promise<Dashboard> | Dashboard) {
  const resolvedDashboard = dashboard ? await dashboard : await getDashboard();
  for (const investment of resolvedDashboard.investments) {
    const tranche = investment.tranches.find((item) => item.id === id);
    if (tranche) return { investment, tranche };
  }
  return null;
}
