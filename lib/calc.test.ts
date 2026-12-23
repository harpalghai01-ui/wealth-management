import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accruedFd,
  allocateFdRedemption,
  allocateSecurityRedemption,
  cumulativeIrr,
  deriveMutualFundPurchase,
  diffDays,
  fdPosition,
  grossProfitOnFullExit,
  lockStatus,
  netProfitOnFullExit,
  profitToDate,
  securityPosition,
  xirr,
} from "./calc";

test("one year of quarterly compounding at 8%", () => {
  const value = accruedFd(100_000, 8, "2025-01-01", "2026-01-01", "2027-01-01");
  assert.ok(Math.abs(value - 108_243.216) < 0.01);
});

test("interest stops at maturity", () => {
  const atMaturity = accruedFd(100_000, 8, "2025-01-01", "2026-01-01", "2026-01-01");
  const later = accruedFd(100_000, 8, "2025-01-01", "2027-06-01", "2026-01-01");
  assert.equal(later, atMaturity);
});

test("mutual fund units and NAV are derived from the amount", () => {
  const fromNav = deriveMutualFundPurchase(10_000, 25, null);
  assert.equal(fromNav.ok, true);
  if (fromNav.ok) assert.equal(fromNav.units, 400);
  const fromUnits = deriveMutualFundPurchase(10_000, null, 400);
  assert.equal(fromUnits.ok, true);
  if (fromUnits.ok) assert.equal(fromUnits.nav, 25);
  assert.equal(deriveMutualFundPurchase(10_000, 25, 400).ok, false);
});

test("XIRR of a one-year lump sum is the total growth", () => {
  const rate = xirr([
    { date: "2025-01-01", amount: -100_000 },
    { date: "2026-01-01", amount: 110_000 },
  ]);
  assert.ok(rate !== null && Math.abs(rate - 0.1) < 0.0001);
  assert.equal(diffDays("2025-01-01", "2026-01-01"), 365);
  const cumulative = cumulativeIrr(rate!, "2025-01-01", "2026-01-01");
  assert.ok(cumulative !== null && Math.abs(cumulative - 0.1) < 0.0001);
});

test("cumulative IRR over two exact years doubles a 10% annual rate", () => {
  const rate = xirr([
    { date: "2025-01-01", amount: -100 },
    { date: "2027-01-01", amount: 121 },
  ]);
  assert.ok(rate !== null && Math.abs(rate - 0.1) < 0.0002);
  const cumulative = cumulativeIrr(rate!, "2025-01-01", "2027-01-01");
  assert.ok(cumulative !== null && Math.abs(cumulative - 0.21) < 0.001);
});

test("lock-in reports remaining days and ends on the anniversary", () => {
  const during = lockStatus("2026-01-01", 365, "2026-11-11");
  assert.equal(during.lockEnd, "2027-01-01");
  assert.equal(during.locked, true);
  assert.equal(during.daysLeft, 51);
  const done = lockStatus("2026-01-01", 365, "2027-01-01");
  assert.equal(done.locked, false);
  assert.equal(done.daysLeft, 0);
  const beforeStart = lockStatus("2026-01-01", 365, "2025-12-31");
  assert.equal(beforeStart.locked, false);
  assert.equal(beforeStart.daysLeft, 0);
});

test("security position ignores future marks and only values holdings when the mark is in the past", () => {
  const futureMark = securityPosition({
    startDate: "2025-01-01",
    amount: 1000,
    units: 100,
    buyPrice: 10,
    allocations: [],
    exitRatePct: 2,
    lockinDays: 365,
    markPrice: 12,
    markDate: "2025-12-31",
    today: "2025-06-01",
  });
  assert.equal(futureMark.pricedAtCost, true);
  assert.equal(futureMark.currentValue, 1000);
  assert.equal(futureMark.metrics.currentValue, 1000);
});

test("security position values a marked holding and prices a later tranche at cost", () => {
  const marked = securityPosition({
    startDate: "2025-01-01",
    amount: 1000,
    units: 100,
    buyPrice: 10,
    allocations: [],
    exitRatePct: 2,
    lockinDays: 365,
    markPrice: 12,
    markDate: "2025-06-01",
    today: "2025-06-01",
  });
  assert.equal(marked.currentValue, 1200);
  assert.equal(marked.locked, true);
  assert.equal(marked.metrics.redeemableValue, 0);
  assert.equal(marked.metrics.lockedValue, 1200);
  assert.equal(marked.metrics.exitLoadIfExitAll, 24);
  assert.equal(grossProfitOnFullExit(marked.metrics), 200);
  assert.equal(netProfitOnFullExit(marked.metrics), 176);
  assert.ok(marked.metrics.irrAbsolute !== null && Math.abs(marked.metrics.irrAbsolute - 0.2) < 0.005);

  const afterMark = securityPosition({
    startDate: "2025-07-01",
    amount: 500,
    units: 40,
    buyPrice: 12.5,
    allocations: [],
    exitRatePct: 0,
    lockinDays: 0,
    markPrice: 12,
    markDate: "2025-06-01",
    today: "2025-08-01",
  });
  assert.equal(afterMark.pricedAtCost, true);
  assert.equal(afterMark.currentValue, 500);
});

test("redemptions reduce remaining cost basis without double-counting redemption proceeds", () => {
  const position = securityPosition({
    startDate: "2025-01-01",
    amount: 1000,
    units: 100,
    buyPrice: 10,
    allocations: [{ date: "2025-03-01", units: 20, gross: 240, exitLoad: 10, net: 230 }],
    exitRatePct: 1,
    lockinDays: 365,
    markPrice: 12,
    markDate: "2025-06-01",
    today: "2025-06-01",
  });
  assert.equal(position.metrics.invested, 800);
  assert.equal(position.metrics.realizedInvested, 200);
  assert.equal(position.metrics.currentValue, 960);
  assert.equal(position.metrics.realizedNet, 230);
  assert.equal(profitToDate(position.metrics), 190);
  assert.equal(grossProfitOnFullExit(position.metrics), 200);
  assert.equal(netProfitOnFullExit(position.metrics), 180.4);
  assert.ok(position.metrics.moic !== null && Math.abs(position.metrics.moic - 1.19) < 0.01);
});

test("redemptions consume the oldest tranche first and load only locked units", () => {
  const result = allocateSecurityRedemption({
    lots: [
      { id: "new", startDate: "2025-01-01", unitsRemaining: 10, lockEnd: "2026-01-01" },
      { id: "old", startDate: "2024-01-01", unitsRemaining: 10, lockEnd: "2024-01-01" },
    ],
    units: 15,
    nav: 10,
    date: "2025-06-01",
    exitRatePct: 1,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(
    result.allocations.map((row) => [row.trancheId, row.units, row.exitLoad, row.net]),
    [
      ["old", 10, 0, 100],
      ["new", 5, 0.5, 49.5],
    ],
  );
  assert.equal(result.gross, 150);
  assert.equal(result.net, 149.5);
  assert.equal(
    allocateSecurityRedemption({
      lots: [{ id: "old", startDate: "2024-01-01", unitsRemaining: 10, lockEnd: "2024-01-01" }],
      units: 11,
      nav: 10,
      date: "2025-06-01",
      exitRatePct: 0,
    }).ok,
    false,
  );
});

test("a sharp short-term loss still produces an annualized rate near a total loss", () => {
  const rate = xirr([
    { date: "2026-11-01", amount: -5000 },
    { date: "2026-11-11", amount: 3750 },
  ]);
  assert.ok(rate !== null && rate < -0.99);
  const cumulative = cumulativeIrr(rate!, "2026-11-01", "2026-11-11");
  assert.ok(cumulative !== null && Math.abs(cumulative + 0.25) < 0.01);
});

test("fixed deposit redemption reduces principal in proportion to cash taken", () => {
  const halfYear = allocateFdRedemption({
    lots: [
      {
        id: "fd",
        startDate: "2025-01-01",
        principalRemaining: 100_000,
        annualRatePct: 8,
        maturityDate: "2027-01-01",
      },
    ],
    cash: 52_020,
    date: "2025-07-02",
  });
  assert.equal(halfYear.ok, true);
  if (!halfYear.ok) return;
  assert.ok(Math.abs(halfYear.allocations[0].units - 50_000) < 20);

  const position = fdPosition({
    startDate: "2025-01-01",
    principal: 100_000,
    annualRatePct: 8,
    maturityDate: "2026-01-01",
    allocations: [],
    today: "2026-06-01",
  });
  assert.equal(position.matured, true);
  assert.ok(Math.abs(position.currentValue - 108_243.22) < 0.05);
  assert.equal(position.metrics.flows.at(-1)?.date, "2026-01-01");
});

test("fixed deposit redemption keeps returned principal out of realized profit", () => {
  const position = fdPosition({
    startDate: "2025-01-01",
    principal: 100_000,
    annualRatePct: 8,
    maturityDate: "2027-01-01",
    allocations: [{ date: "2025-07-02", units: 50_000, gross: 52_020, net: 52_020 }],
    today: "2025-07-02",
  });
  assert.equal(position.metrics.invested, 50_000);
  assert.equal(position.metrics.realizedInvested, 50_000);
  assert.equal(profitToDate(position.metrics), 4_034.36);
});
