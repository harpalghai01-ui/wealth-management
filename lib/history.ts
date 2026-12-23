import { accruedFd, addDays, todayISO } from "./calc";
import {
  getCachedInvestmentHistory,
  getCachedPortfolioHistory,
  getStoredNavPriceHistory,
  getYahooPriceHistory,
  loadState,
  resolveInvestmentId,
  saveCachedInvestmentHistory,
  saveCachedPortfolioHistory,
} from "./db";
import type { Kind } from "./types";

export type HistoryPoint = {
  date: string;
  nav: number | null;
  marketValue: number;
  investedValue: number;
  profitLoss: number;
};

const HISTORY_WINDOW_DAYS = 120;

function historyWindowStart(date: string) {
  return addDays(date, -HISTORY_WINDOW_DAYS);
}

function getHistoryStart(earliestHolding: string, windowStart: string) {
  return earliestHolding > windowStart ? earliestHolding : windowStart;
}

function investmentPrices(
  investmentId: string,
  kind: Kind,
  ticker: string | null,
  start: string,
  end: string,
  state: ReturnType<typeof loadState>,
) {
  const prices = new Map<string, number>();
  const lowerBound = addDays(start, -10);
  if (kind === "mf") {
    for (const price of getStoredNavPriceHistory(investmentId, { start: lowerBound, end })) {
      prices.set(price.date, price.nav);
    }
  } else if (kind === "stock" || kind === "etf") {
    if (ticker) {
      for (const price of getYahooPriceHistory(investmentId, { start: lowerBound, end })) {
        prices.set(String(price.date), Number(price.close));
      }
    }
  }
  const priority: Record<string, number> = { existing: 1, yahoo: 1, integration: 2, manual: 3 };
  const valuations = state.valuations
    .filter((valuation) => valuation.investmentId === investmentId && valuation.asOf >= lowerBound && valuation.asOf <= end)
    .sort((a, b) => a.asOf.localeCompare(b.asOf) || (priority[a.source] ?? 0) - (priority[b.source] ?? 0));
  for (const valuation of valuations) prices.set(valuation.asOf, valuation.price);
  return [...prices]
    .filter(([date, price]) => date >= lowerBound && date <= end && Number.isFinite(price) && price > 0)
    .map(([date, price]) => ({ date, price }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function priceOnOrBefore(prices: { date: string; price: number }[], date: string) {
  let low = 0;
  let high = prices.length - 1;
  let result: number | null = null;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (prices[middle].date <= date) {
      result = prices[middle].price;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return result;
}

function groupAllocations(allocations: ReturnType<typeof loadState>["allocations"]) {
  const grouped = new Map<string, ReturnType<typeof loadState>["allocations"]>();
  for (const allocation of allocations) {
    const trancheAllocations = grouped.get(allocation.trancheId) ?? [];
    trancheAllocations.push(allocation);
    grouped.set(allocation.trancheId, trancheAllocations);
  }
  return grouped;
}

function redeemedUnitsOn(
  allocations: Map<string, ReturnType<typeof loadState>["allocations"]>,
  trancheId: string,
  date: string,
) {
  let units = 0;
  for (const allocation of allocations.get(trancheId) ?? []) {
    if (allocation.redeemedOn > date) break;
    units += allocation.units;
  }
  return units;
}

function valueOnDate(
  investmentId: string,
  kind: Kind,
  tranches: ReturnType<typeof loadState>["tranches"],
  allocations: Map<string, ReturnType<typeof loadState>["allocations"]>,
  date: string,
  price: number | null,
) {
  let marketValue = 0;
  for (const tranche of tranches) {
    if (tranche.investmentId !== investmentId || tranche.startDate > date) continue;
    const redeemedUnits = redeemedUnitsOn(allocations, tranche.id, date);
    if (kind === "fd") {
      const principal = Math.max(0, tranche.amount - redeemedUnits);
      if (principal > 0) {
        marketValue += accruedFd(
          principal,
          tranche.annualRatePct ?? 0,
          tranche.startDate,
          date,
          tranche.maturityDate ?? tranche.startDate,
        );
      }
    } else {
      const units = Math.max(0, (tranche.units ?? 0) - redeemedUnits);
      marketValue += units * (price ?? tranche.buyPrice ?? 0);
    }
  }
  return Math.round(marketValue * 100) / 100;
}

function investedOnDate(
  investmentId: string,
  kind: Kind,
  tranches: ReturnType<typeof loadState>["tranches"],
  allocations: Map<string, ReturnType<typeof loadState>["allocations"]>,
  date: string,
) {
  let investedValue = 0;
  for (const tranche of tranches) {
    if (tranche.investmentId !== investmentId || tranche.startDate > date) continue;
    const redeemedUnits = redeemedUnitsOn(allocations, tranche.id, date);
    const originalBasis = kind === "fd" ? tranche.amount : (tranche.units ?? 0) * (tranche.buyPrice ?? 0);
    const realizedBasis = kind === "fd" ? redeemedUnits : redeemedUnits * (tranche.buyPrice ?? 0);
    investedValue += Math.max(0, originalBasis - realizedBasis);
  }
  return Math.round(investedValue * 100) / 100;
}

function historyPoint(date: string, nav: number | null, marketValue: number, investedValue: number): HistoryPoint {
  const roundedMarketValue = Math.round(marketValue * 100) / 100;
  const roundedInvestedValue = Math.round(investedValue * 100) / 100;
  return {
    date,
    nav,
    marketValue: roundedMarketValue,
    investedValue: roundedInvestedValue,
    profitLoss: Math.round((roundedMarketValue - roundedInvestedValue) * 100) / 100,
  };
}

export function getInvestmentHistory(investmentId: string, today = todayISO()): HistoryPoint[] {
  const id = resolveInvestmentId(investmentId);
  const state = loadState();
  const investment = state.investments.find((item) => item.id === id);
  if (!investment) throw new Error("That investment was not found.");
  const tranches = state.tranches.filter((tranche) => tranche.investmentId === id);
  if (!tranches.length) return [];
  const allocations = groupAllocations(state.allocations);
  const earliest = tranches.reduce(
    (value, tranche) => (tranche.startDate < value ? tranche.startDate : value),
    tranches[0].startDate,
  );
  const start = getHistoryStart(earliest, historyWindowStart(today));
  const prices = investmentPrices(id, investment.kind, investment.ticker, start, today, state);
  const cached = getCachedInvestmentHistory(id, start, today);
  const cachedByDate = new Map(cached.map((point) => [point.date, point]));
  const candidates: { date: string; nav: number | null; price: number | null }[] = [];
  if (investment.kind === "fd") {
    for (let date = start; date <= today; date = addDays(date, 1)) {
      if (!cachedByDate.has(date)) candidates.push({ date, nav: null, price: null });
    }
  } else {
    const priceByDate = new Map(prices.map((price) => [price.date, price.price]));
    const knownDates = [...priceByDate.keys()].filter((date) => date >= start);
    for (const date of knownDates) {
      if (cachedByDate.has(date)) continue;
      const price = priceByDate.get(date) ?? null;
      candidates.push({ date, nav: price, price });
    }
  }
  const calculated = candidates.map(({ date, nav, price }) => historyPoint(
    date,
    nav,
    valueOnDate(id, investment.kind, tranches, allocations, date, price),
    investedOnDate(id, investment.kind, tranches, allocations, date),
  ));
  saveCachedInvestmentHistory(id, calculated);
  const byDate = new Map(cached.map((point) => [point.date, point]));
  for (const point of calculated) byDate.set(point.date, point);
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function getPortfolioHistory(today = todayISO()): HistoryPoint[] {
  const state = loadState();
  const start = historyWindowStart(today);
  const allocations = groupAllocations(state.allocations);
  const cached = getCachedPortfolioHistory(start, today);
  const cachedByDate = new Map(cached.map((point) => [point.date, point]));
  const pricesByInvestment = new Map<string, { date: string; price: number }[]>();
  const tranchesByInvestment = new Map<string, typeof state.tranches>();
  for (const investment of state.investments) {
    tranchesByInvestment.set(
      investment.id,
      state.tranches.filter((tranche) => tranche.investmentId === investment.id),
    );
    pricesByInvestment.set(
      investment.id,
      investmentPrices(investment.id, investment.kind, investment.ticker, start, today, state),
    );
  }
  const points: HistoryPoint[] = [];
  for (let date = start; date <= today; date = addDays(date, 1)) {
    if (cachedByDate.has(date)) continue;
    let marketValue = 0;
    let investedValue = 0;
    for (const investment of state.investments) {
      const prices = pricesByInvestment.get(investment.id) ?? [];
      const tranches = tranchesByInvestment.get(investment.id) ?? [];
      marketValue += valueOnDate(
        investment.id,
        investment.kind,
        tranches,
        allocations,
        date,
        investment.kind === "fd" ? null : priceOnOrBefore(prices, date),
      );
      investedValue += investedOnDate(investment.id, investment.kind, tranches, allocations, date);
    }
    points.push(historyPoint(date, null, marketValue, investedValue));
  }
  saveCachedPortfolioHistory(points);
  const byDate = new Map<string, HistoryPoint>(cached.map((point) => [point.date, point]));
  for (const point of points) byDate.set(point.date, point);
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
