export type Flow = { date: string; amount: number };

export type Metrics = {
  invested: number;
  realizedInvested: number;
  currentValue: number;
  realizedGross: number;
  realizedNet: number;
  moic: number | null;
  irrAnnualized: number | null;
  irrAbsolute: number | null;
  redeemableValue: number;
  lockedValue: number;
  exitLoadIfExitAll: number;
  pricedAtCost: boolean;
  flows: Flow[];
};

export type Allocation = {
  trancheId: string;
  units: number;
  gross: number;
  exitLoad: number;
  net: number;
};

export type AllocationResult =
  | {
      ok: true;
      allocations: Allocation[];
      units: number;
      gross: number;
      exitLoad: number;
      net: number;
    }
  | { ok: false; error: string };

export function round(value: number, digits: number): number {
  return Number(value.toFixed(digits));
}

export function parseISODate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function diffDays(from: string, to: string): number {
  return Math.round((parseISODate(to).getTime() - parseISODate(from).getTime()) / 86_400_000);
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function todayISO(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function emptyMetrics(): Metrics {
  return {
    invested: 0,
    realizedInvested: 0,
    currentValue: 0,
    realizedGross: 0,
    realizedNet: 0,
    moic: null,
    irrAnnualized: null,
    irrAbsolute: null,
    redeemableValue: 0,
    lockedValue: 0,
    exitLoadIfExitAll: 0,
    pricedAtCost: false,
    flows: [],
  };
}

export function totalInvested(metrics: Pick<Metrics, "invested" | "realizedInvested">): number {
  return round(metrics.invested + metrics.realizedInvested, 2);
}

export function profitToDate(metrics: Metrics): number {
  return round(metrics.currentValue + metrics.realizedNet - totalInvested(metrics), 2);
}

export function grossProfitOnFullExit(metrics: Metrics): number {
  return round(metrics.currentValue + metrics.realizedGross - totalInvested(metrics), 2);
}

export function netProfitOnFullExit(metrics: Metrics): number {
  return round(
    metrics.currentValue - metrics.exitLoadIfExitAll + metrics.realizedNet - totalInvested(metrics),
    2,
  );
}

export function xirr(flows: Flow[]): number | null {
  const items = flows.filter((flow) => Number.isFinite(flow.amount) && flow.amount !== 0);
  if (items.length < 2) return null;
  if (!items.some((flow) => flow.amount < 0) || !items.some((flow) => flow.amount > 0)) return null;

  const start = items.reduce((min, flow) => (flow.date < min ? flow.date : min), items[0].date);
  const end = items.reduce((max, flow) => (flow.date > max ? flow.date : max), items[0].date);
  if (start === end) {
    const total = items.reduce((sum, flow) => sum + flow.amount, 0);
    return Math.abs(total) <= 0.05 ? 0 : null;
  }

  const npv = (rate: number) => {
    let total = 0;
    for (const flow of items) {
      const years = diffDays(start, flow.date) / 365;
      total += flow.amount / Math.pow(1 + rate, years);
    }
    return total;
  };

  let low = -0.9999;
  let high = 1;
  let npvLow = npv(low);
  let npvHigh = npv(high);
  if (!Number.isFinite(npvLow) || !Number.isFinite(npvHigh)) return null;
  let guard = 0;
  while (npvLow * npvHigh > 0 && guard < 80) {
    if (npvLow < 0 && low > -1 + 1e-12) {
      low = -1 + (1 + low) / 10;
      npvLow = npv(low);
    } else if (high < 1_000_000) {
      high *= 2;
      npvHigh = npv(high);
    } else {
      break;
    }
    guard += 1;
    if (!Number.isFinite(npvLow) || !Number.isFinite(npvHigh)) return null;
  }
  if (!Number.isFinite(npvHigh) || npvLow * npvHigh > 0) return null;

  for (let step = 0; step < 80; step += 1) {
    const mid = (low + high) / 2;
    const value = npv(mid);
    if (!Number.isFinite(value)) return null;
    if (Math.abs(value) < 1e-6) return mid;
    if (npvLow * value <= 0) {
      high = mid;
      npvHigh = value;
    } else {
      low = mid;
      npvLow = value;
    }
  }
  return (low + high) / 2;
}

export function cumulativeIrr(annualized: number, start: string, end: string): number | null {
  if (!Number.isFinite(annualized) || annualized <= -1) return null;
  const days = diffDays(start, end);
  if (days <= 0) return annualized === 0 ? 0 : null;
  return Math.pow(1 + annualized, days / 365) - 1;
}

export function accruedFd(
  principal: number,
  annualRatePct: number,
  start: string,
  asOf: string,
  maturity: string,
): number {
  if (!(principal > 0)) return 0;
  const end = asOf < maturity ? asOf : maturity;
  const days = diffDays(start, end);
  if (days <= 0) return principal;
  const periodic = annualRatePct / 100 / 4;
  return principal * Math.pow(1 + periodic, (4 * days) / 365);
}

type MoneyFields = Omit<Metrics, "moic" | "irrAnnualized" | "irrAbsolute">;

function finalize(fields: MoneyFields): Metrics {
  const irrAnnualized = xirr(fields.flows);
  const dates = fields.flows.map((flow) => flow.date).sort();
  const irrAbsolute =
    irrAnnualized === null || dates.length === 0
      ? null
      : cumulativeIrr(irrAnnualized, dates[0], dates[dates.length - 1]);
  return {
    ...fields,
    moic:
      totalInvested(fields) > 0
        ? (fields.currentValue + fields.realizedNet) / totalInvested(fields)
        : null,
    irrAnnualized,
    irrAbsolute,
  };
}

export function combineMetrics(parts: Metrics[]): Metrics {
  if (!parts.length) return emptyMetrics();
  return finalize({
    invested: round(parts.reduce((sum, part) => sum + part.invested, 0), 2),
    realizedInvested: round(parts.reduce((sum, part) => sum + part.realizedInvested, 0), 2),
    currentValue: round(parts.reduce((sum, part) => sum + part.currentValue, 0), 2),
    realizedGross: round(parts.reduce((sum, part) => sum + part.realizedGross, 0), 2),
    realizedNet: round(parts.reduce((sum, part) => sum + part.realizedNet, 0), 2),
    redeemableValue: round(parts.reduce((sum, part) => sum + part.redeemableValue, 0), 2),
    lockedValue: round(parts.reduce((sum, part) => sum + part.lockedValue, 0), 2),
    exitLoadIfExitAll: round(parts.reduce((sum, part) => sum + part.exitLoadIfExitAll, 0), 2),
    pricedAtCost: parts.some((part) => part.pricedAtCost),
    flows: parts.flatMap((part) => part.flows),
  });
}

export function lockStatus(startDate: string, lockinDays: number, on: string) {
  const lockEnd = addDays(startDate, lockinDays);
  const locked = on >= startDate && on < lockEnd;
  return {
    lockEnd,
    locked,
    daysLeft: locked ? diffDays(on, lockEnd) : 0,
  };
}

export function securityPosition(input: {
  startDate: string;
  amount: number;
  units: number;
  buyPrice: number;
  allocations: { date: string; units: number; gross: number; exitLoad: number; net: number }[];
  exitRatePct: number;
  lockinDays: number;
  markPrice: number | null;
  markDate: string | null;
  today: string;
}): {
  remainingUnits: number;
  price: number;
  pricedAtCost: boolean;
  currentValue: number;
  lockEnd: string;
  daysLeft: number;
  locked: boolean;
  metrics: Metrics;
} {
  const sold = round(
    input.allocations.reduce((sum, allocation) => sum + allocation.units, 0),
    6,
  );
  const remainingUnits = round(Math.max(0, input.units - sold), 6);
  const useMark =
    input.markPrice !== null &&
    input.markDate !== null &&
    input.markDate <= input.today &&
    input.startDate <= input.markDate;
  const price = useMark ? input.markPrice! : input.buyPrice;
  const currentValue = round(remainingUnits * price, 2);
  const lock = lockStatus(input.startDate, input.lockinDays, input.today);
  const redeemedUnits = round(
    input.allocations.reduce((sum, allocation) => sum + allocation.units, 0),
    6,
  );
  const invested = round(Math.max(0, input.amount - redeemedUnits * input.buyPrice), 2);
  const realizedInvested = round(input.amount - invested, 2);
  const realizedGross = round(
    input.allocations.reduce((sum, allocation) => sum + allocation.gross, 0),
    2,
  );
  const realizedNet = round(
    input.allocations.reduce((sum, allocation) => sum + allocation.net, 0),
    2,
  );
  const exitLoadIfExitAll = lock.locked ? round((currentValue * input.exitRatePct) / 100, 2) : 0;
  const flows: Flow[] = [{ date: input.startDate, amount: -round(input.amount, 2) }];
  for (const allocation of input.allocations) {
    if (allocation.net !== 0) flows.push({ date: allocation.date, amount: allocation.net });
  }
  if (currentValue > 0) {
    flows.push({ date: useMark ? input.markDate! : input.today, amount: currentValue });
  }
  return {
    remainingUnits,
    price,
    pricedAtCost: !useMark,
    currentValue,
    lockEnd: lock.lockEnd,
    daysLeft: lock.daysLeft,
    locked: lock.locked,
    metrics: finalize({
      invested,
      realizedInvested,
      currentValue,
      realizedGross,
      realizedNet,
      redeemableValue: lock.locked ? 0 : currentValue,
      lockedValue: lock.locked ? currentValue : 0,
      exitLoadIfExitAll,
      pricedAtCost: !useMark,
      flows,
    }),
  };
}

export function fdPosition(input: {
  startDate: string;
  principal: number;
  annualRatePct: number;
  maturityDate: string;
  allocations: { date: string; units: number; gross: number; net: number }[];
  today: string;
}): {
  remainingPrincipal: number;
  currentValue: number;
  matured: boolean;
  daysToMaturity: number;
  metrics: Metrics;
} {
  const withdrawn = round(
    input.allocations.reduce((sum, allocation) => sum + allocation.units, 0),
    2,
  );
  const remainingPrincipal = round(Math.max(0, input.principal - withdrawn), 2);
  const currentValue = round(
    accruedFd(
      remainingPrincipal,
      input.annualRatePct,
      input.startDate,
      input.today,
      input.maturityDate,
    ),
    2,
  );
  const matured = input.today >= input.maturityDate;
  const realizedGross = round(
    input.allocations.reduce((sum, allocation) => sum + allocation.gross, 0),
    2,
  );
  const realizedNet = round(input.allocations.reduce((sum, allocation) => sum + allocation.net, 0), 2);
  const realizedInvested = round(input.principal - remainingPrincipal, 2);
  const flows: Flow[] = [{ date: input.startDate, amount: -round(input.principal, 2) }];
  for (const allocation of input.allocations) {
    if (allocation.net !== 0) flows.push({ date: allocation.date, amount: allocation.net });
  }
  if (currentValue > 0) {
    flows.push({
      date: matured ? input.maturityDate : input.today,
      amount: currentValue,
    });
  }
  return {
    remainingPrincipal,
    currentValue,
    matured,
    daysToMaturity: diffDays(input.today, input.maturityDate),
    metrics: finalize({
      invested: remainingPrincipal,
      realizedInvested,
      currentValue,
      realizedGross,
      realizedNet,
      redeemableValue: currentValue,
      lockedValue: 0,
      exitLoadIfExitAll: 0,
      pricedAtCost: false,
      flows,
    }),
  };
}

export function deriveMutualFundPurchase(
  amount: number,
  nav: number | null,
  units: number | null,
): { ok: true; nav: number; units: number } | { ok: false; error: string } {
  if (!(amount > 0)) return { ok: false, error: "Enter an invested amount above zero." };
  const hasNav = nav !== null;
  const hasUnits = units !== null;
  if (hasNav === hasUnits) {
    return { ok: false, error: "Enter either the NAV or the units, along with the amount." };
  }
  if (hasNav) {
    if (!(nav! > 0)) return { ok: false, error: "NAV must be above zero." };
    return { ok: true, nav: nav!, units: round(amount / nav!, 6) };
  }
  if (!(units! > 0)) return { ok: false, error: "Units must be above zero." };
  return { ok: true, nav: round(amount / units!, 4), units: units! };
}

export function unitsFromRedemption(input: {
  units: number | null;
  amount: number | null;
  nav: number;
}): { ok: true; units: number } | { ok: false; error: string } {
  if (!(input.nav > 0)) return { ok: false, error: "Enter a NAV above zero." };
  const hasUnits = input.units !== null;
  const hasAmount = input.amount !== null;
  if (!hasUnits && !hasAmount) {
    return { ok: false, error: "Enter the units redeemed or the amount redeemed." };
  }
  if (hasUnits && !(input.units! > 0)) return { ok: false, error: "Units must be above zero." };
  if (hasAmount && !(input.amount! > 0)) return { ok: false, error: "Amount must be above zero." };
  if (hasUnits && hasAmount) {
    const implied = round(input.units! * input.nav, 2);
    if (Math.abs(implied - input.amount!) > 0.05) {
      return { ok: false, error: "Units × NAV does not match the amount." };
    }
  }
  const units = hasUnits ? round(input.units!, 6) : round(input.amount! / input.nav, 6);
  if (!(units > 0)) return { ok: false, error: "That amount is too small to redeem any units." };
  return { ok: true, units };
}

export function securityLotsOn(
  tranches: { id: string; startDate: string; units: number; lockEnd: string }[],
  allocations: { trancheId: string; date: string; units: number }[],
  date: string,
) {
  return tranches.map((tranche) => ({
    id: tranche.id,
    startDate: tranche.startDate,
    lockEnd: tranche.lockEnd,
    unitsRemaining: round(
      tranche.units -
        allocations
          .filter((allocation) => allocation.trancheId === tranche.id && allocation.date <= date)
          .reduce((sum, allocation) => sum + allocation.units, 0),
      6,
    ),
  }));
}

export function fdLotsOn(
  tranches: {
    id: string;
    startDate: string;
    principal: number;
    annualRatePct: number;
    maturityDate: string;
  }[],
  allocations: { trancheId: string; date: string; units: number }[],
  date: string,
) {
  return tranches.map((tranche) => ({
    id: tranche.id,
    startDate: tranche.startDate,
    annualRatePct: tranche.annualRatePct,
    maturityDate: tranche.maturityDate,
    principalRemaining: round(
      tranche.principal -
        allocations
          .filter((allocation) => allocation.trancheId === tranche.id && allocation.date <= date)
          .reduce((sum, allocation) => sum + allocation.units, 0),
      2,
    ),
  }));
}

export function allocateSecurityRedemption(input: {
  lots: { id: string; startDate: string; unitsRemaining: number; lockEnd: string }[];
  units: number;
  nav: number;
  date: string;
  exitRatePct: number;
}): AllocationResult {
  if (!(input.units > 0)) return { ok: false, error: "Enter units above zero." };
  if (!(input.nav > 0)) return { ok: false, error: "Enter a NAV above zero." };
  const lots = [...input.lots].sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id),
  );
  let unitsLeft = round(input.units, 6);
  const allocations: Allocation[] = [];
  for (const lot of lots) {
    if (unitsLeft <= 0.0000005) break;
    const available = round(lot.unitsRemaining, 6);
    if (available <= 0) continue;
    if (input.date < lot.startDate) {
      return {
        ok: false,
        error: "That date is before some of the units needed for this redemption were bought.",
      };
    }
    const take = round(Math.min(available, unitsLeft), 6);
    const gross = round(take * input.nav, 2);
    const exitLoad = input.date < lot.lockEnd ? round((gross * input.exitRatePct) / 100, 2) : 0;
    allocations.push({
      trancheId: lot.id,
      units: take,
      gross,
      exitLoad,
      net: round(gross - exitLoad, 2),
    });
    unitsLeft = round(unitsLeft - take, 6);
  }
  if (unitsLeft > 0.0000005) {
    return { ok: false, error: "That is more than the units still held on that date." };
  }
  return {
    ok: true,
    allocations,
    units: round(input.units, 6),
    gross: round(allocations.reduce((sum, row) => sum + row.gross, 0), 2),
    exitLoad: round(allocations.reduce((sum, row) => sum + row.exitLoad, 0), 2),
    net: round(allocations.reduce((sum, row) => sum + row.net, 0), 2),
  };
}

export function fdValueAt(lot: {
  startDate: string;
  principalRemaining: number;
  annualRatePct: number;
  maturityDate: string;
}, date: string): number {
  return round(
    accruedFd(lot.principalRemaining, lot.annualRatePct, lot.startDate, date, lot.maturityDate),
    2,
  );
}

export function allocateFdRedemption(input: {
  lots: {
    id: string;
    startDate: string;
    principalRemaining: number;
    annualRatePct: number;
    maturityDate: string;
  }[];
  cash: number;
  date: string;
}): AllocationResult {
  if (!(input.cash > 0)) return { ok: false, error: "Enter an amount above zero." };
  const lots = [...input.lots].sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id),
  );
  const available = lots
    .filter((lot) => lot.principalRemaining > 0 && input.date >= lot.startDate)
    .map((lot) => ({ lot, value: fdValueAt(lot, input.date) }));
  const total = round(available.reduce((sum, row) => sum + row.value, 0), 2);
  if (total <= 0) return { ok: false, error: "No deposit was active on that date." };
  if (input.cash > total + 0.01) {
    return { ok: false, error: "That is more than the accrued value on that date." };
  }
  const cashTarget = input.cash >= total - 0.01 ? total : round(input.cash, 2);
  let cashLeft = cashTarget;
  const allocations: Allocation[] = [];
  available.forEach((row, index) => {
    if (cashLeft <= 0.009) return;
    const isLast = index === available.length - 1 || cashLeft >= row.value - 0.009;
    const take = isLast && cashLeft >= row.value - 0.009 ? row.value : round(Math.min(row.value, cashLeft), 2);
    const full = Math.abs(take - row.value) <= 0.01;
    const principalCut = full
      ? round(row.lot.principalRemaining, 2)
      : round(row.lot.principalRemaining * (take / row.value), 2);
    allocations.push({
      trancheId: row.lot.id,
      units: principalCut,
      gross: take,
      exitLoad: 0,
      net: take,
    });
    cashLeft = round(cashLeft - take, 2);
  });
  if (cashLeft > 0.05) {
    return { ok: false, error: "That amount could not be allocated across the deposits." };
  }
  const units = round(allocations.reduce((sum, row) => sum + row.units, 0), 2);
  const gross = round(allocations.reduce((sum, row) => sum + row.gross, 0), 2);
  return { ok: true, allocations, units, gross, exitLoad: 0, net: gross };
}

export function comparePerformance<T extends { name: string; metrics: Metrics }>(a: T, b: T): number {
  const irr = compareNullableDesc(a.metrics.irrAnnualized, b.metrics.irrAnnualized);
  if (irr) return irr;
  const moic = compareNullableDesc(a.metrics.moic, b.metrics.moic);
  if (moic) return moic;
  return a.name.localeCompare(b.name);
}

function compareNullableDesc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}
