"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deriveMutualFundPurchase, round, todayISO, unitsFromRedemption } from "@/lib/calc";
import { requireAuthenticated } from "@/lib/auth";
import {
  InputError,
  addTranche,
  addValuation,
  cloneInvestment,
  cloneTranche,
  createInvestment,
  createPortfolio,
  deleteInvestment,
  deletePortfolio,
  deleteTranche,
  moveInvestment,
  redeemFd,
  redeemSecurity,
  renamePortfolio,
  saveNavIntegration,
  saveYahooTicker,
  toggleInvestmentMark,
  updateInvestment,
  updateTranche,
} from "@/lib/db";
import type { Kind, TrancheDraft } from "@/lib/types";

export type ActionResult = { error: string; saved?: boolean };

function saved(): ActionResult {
  refresh();
  return { error: "", saved: true };
}

function refresh() {
  revalidatePath("/", "layout");
}

function readText(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function readOptionalNumber(
  formData: FormData,
  key: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  const raw = readText(formData, key);
  if (!raw) return { ok: true, value: null };
  const value = Number(raw);
  if (!Number.isFinite(value)) return { ok: false, error: "Enter a valid number." };
  return { ok: true, value };
}

function readDate(formData: FormData, key: string): string | null {
  const raw = readText(formData, key);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [year, month, day] = raw.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return raw;
}

function readKind(value: string): Kind | null {
  if (value === "mf" || value === "stock" || value === "etf" || value === "fd") return value;
  return null;
}

function notFuture(date: string, today: string, label: string) {
  return date > today ? `${label} cannot be in the future.` : null;
}

function readLockin(formData: FormData): { ok: true; days: number } | { ok: false; error: string } {
  const amount = readOptionalNumber(formData, "lockin");
  if (!amount.ok) return amount;
  if (amount.value === null) return { ok: true, days: 0 };
  if (amount.value < 0) return { ok: false, error: "Lock-in cannot be negative." };
  const unit = readText(formData, "lockinUnit") || "days";
  if (unit === "years") {
    if (amount.value > 100) return { ok: false, error: "Lock-in must be 100 years or less." };
    return { ok: true, days: Math.round(amount.value * 365) };
  }
  if (!Number.isInteger(amount.value)) {
    return { ok: false, error: "Lock-in in days has to be a whole number. Switch the unit to years for a fraction." };
  }
  if (amount.value > 36_500) return { ok: false, error: "Lock-in must be 100 years or less." };
  return { ok: true, days: amount.value };
}

function readExitRate(formData: FormData): { ok: true; rate: number } | { ok: false; error: string } {
  const amount = readOptionalNumber(formData, "exitRate");
  if (!amount.ok) return amount;
  if (amount.value === null) return { ok: true, rate: 0 };
  if (amount.value < 0 || amount.value > 100) {
    return { ok: false, error: "Exit rate must be between 0 and 100 percent." };
  }
  return { ok: true, rate: amount.value };
}

function readTranche(
  kind: Kind,
  formData: FormData,
  today: string,
): { ok: true; value: TrancheDraft } | { ok: false; error: string } {
  const startDate = readDate(formData, "startDate");
  if (!startDate) return { ok: false, error: "Enter a valid start date." };
  const future = notFuture(startDate, today, "The start date");
  if (future) return { ok: false, error: future };

  if (kind === "fd") {
    const principal = readOptionalNumber(formData, "principal");
    const rate = readOptionalNumber(formData, "annualRate");
    const maturityDate = readDate(formData, "maturityDate");
    if (!principal.ok) return principal;
    if (!rate.ok) return rate;
    if (principal.value === null || principal.value <= 0) {
      return { ok: false, error: "Enter a principal above zero." };
    }
    if (rate.value === null || rate.value < 0 || rate.value > 100) {
      return { ok: false, error: "Enter an annual interest rate between 0 and 100." };
    }
    if (!maturityDate) return { ok: false, error: "Enter a valid maturity date." };
    if (maturityDate <= startDate) {
      return { ok: false, error: "Maturity has to be after the start date." };
    }
    return {
      ok: true,
      value: {
        startDate,
        amount: round(principal.value, 2),
        units: null,
        buyPrice: null,
        maturityDate,
        annualRatePct: rate.value,
      },
    };
  }

  if (kind === "mf") {
    const amount = readOptionalNumber(formData, "amount");
    const nav = readOptionalNumber(formData, "nav");
    const units = readOptionalNumber(formData, "units");
    if (!amount.ok) return amount;
    if (!nav.ok) return nav;
    if (!units.ok) return units;
    if (amount.value === null) return { ok: false, error: "Enter the amount invested." };
    const derived = deriveMutualFundPurchase(amount.value, nav.value, units.value);
    if (!derived.ok) return derived;
    return {
      ok: true,
      value: {
        startDate,
        amount: round(amount.value, 2),
        units: derived.units,
        buyPrice: derived.nav,
        maturityDate: null,
        annualRatePct: null,
      },
    };
  }

  const quantity = readOptionalNumber(formData, "quantity");
  const price = readOptionalNumber(formData, "price");
  if (!quantity.ok) return quantity;
  if (!price.ok) return price;
  if (quantity.value === null || quantity.value <= 0) {
    return { ok: false, error: "Enter a quantity above zero." };
  }
  if (price.value === null || price.value <= 0) {
    return { ok: false, error: "Enter a price above zero." };
  }
  return {
    ok: true,
    value: {
      startDate,
      amount: round(quantity.value * price.value, 2),
      units: quantity.value,
      buyPrice: price.value,
      maturityDate: null,
      annualRatePct: null,
    },
  };
}

export async function createPortfolioAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const name = readText(formData, "name");
  if (!name) return { error: "Give the portfolio a name." };
  if (name.length > 80) return { error: "Use a name under 80 characters." };
  createPortfolio(name);
  return saved();
}

export async function saveNavIntegrationAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const url = readText(formData, "url");
  if (!investmentId) return { error: "Select a scheme." };
  try {
    saveNavIntegration(investmentId, url || null);
    revalidatePath("/integration");
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function saveYahooTickerAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const ticker = readText(formData, "ticker");
  if (!investmentId) return { error: "Select a stock or ETF." };
  if (!ticker) return { error: "Enter the Yahoo Finance ticker." };
  try {
    saveYahooTicker(investmentId, ticker);
    revalidatePath("/integration");
    revalidatePath("/latest-navs");
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function renamePortfolioAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const id = readText(formData, "portfolioId");
  const name = readText(formData, "name");
  if (!name) return { error: "Give the portfolio a name." };
  if (name.length > 80) return { error: "Use a name under 80 characters." };
  try {
    renamePortfolio(id, name);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

function readInvestment(formData: FormData):
  | { error: string }
  | {
      value: {
        portfolioId: string;
        kind: Kind;
        name: string;
        ticker: string | null;
        exitRatePct: number;
        lockinDays: number;
        tranche: TrancheDraft;
      };
    } {
  const portfolioId = readText(formData, "portfolioId");
  const kind = readKind(readText(formData, "kind"));
  if (!kind) return { error: "Choose mutual fund, stock, ETF, or fixed deposit." };
  const tranche = readTranche(kind, formData, todayISO());
  if (!tranche.ok) return { error: tranche.error };
  const exitRate = kind === "fd" ? { ok: true as const, rate: 0 } : readExitRate(formData);
  if (!exitRate.ok) return { error: exitRate.error };
  const lockin = kind === "fd" ? { ok: true as const, days: 0 } : readLockin(formData);
  if (!lockin.ok) return { error: lockin.error };
  let name = readText(formData, "name");
  let ticker = readText(formData, "ticker").toUpperCase();
  if (kind === "stock" || kind === "etf") {
    if (!ticker) return { error: "Enter the ticker." };
    if (ticker.length > 32) return { error: "Ticker must be 32 characters or less." };
    if (!name) name = ticker;
  } else {
    ticker = "";
    if (!name) return { error: kind === "fd" ? "Enter the bank name." : "Enter the mutual fund name." };
  }
  if (name.length > 120) return { error: "Use a shorter name." };
  return {
    value: {
      portfolioId,
      kind,
      name,
      ticker: ticker || null,
      exitRatePct: exitRate.rate,
      lockinDays: lockin.days,
      tranche: tranche.value,
    },
  };
}

export async function createInvestmentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const parsed = readInvestment(formData);
  if ("error" in parsed) return { error: parsed.error };
  try {
    createInvestment(parsed.value);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function updateInvestmentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const id = readText(formData, "investmentId");
  const parsed = readInvestment(formData);
  if ("error" in parsed) return { error: parsed.error };
  try {
    updateInvestment(id, parsed.value);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function moveInvestmentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const portfolioId = readText(formData, "portfolioId");
  if (!investmentId) return { error: "Select an investment to move." };
  if (!portfolioId) return { error: "Select a destination portfolio." };
  try {
    moveInvestment(investmentId, portfolioId);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function cloneInvestmentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const sourceId = readText(formData, "sourceId");
  const parsed = readInvestment(formData);
  if ("error" in parsed) return { error: parsed.error };
  try {
    cloneInvestment(sourceId, parsed.value);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function addTrancheAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const portfolioId = readText(formData, "portfolioId") || undefined;
  const kind = readKind(readText(formData, "kind"));
  if (!kind) return { error: "That investment could not be updated." };
  const tranche = readTranche(kind, formData, todayISO());
  if (!tranche.ok) return { error: tranche.error };
  try {
    addTranche(investmentId, tranche.value, portfolioId);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function updateTrancheAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const trancheId = readText(formData, "trancheId");
  const kind = readKind(readText(formData, "kind"));
  if (!kind) return { error: "That investment could not be updated." };
  if (!trancheId) return { error: "Choose a tranche to edit." };
  const tranche = readTranche(kind, formData, todayISO());
  if (!tranche.ok) return { error: tranche.error };
  try {
    updateTranche(trancheId, investmentId, tranche.value);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function cloneTrancheAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const sourceId = readText(formData, "sourceId");
  const kind = readKind(readText(formData, "kind"));
  if (!kind) return { error: "That investment could not be updated." };
  if (!sourceId) return { error: "Choose a tranche to clone." };
  const tranche = readTranche(kind, formData, todayISO());
  if (!tranche.ok) return { error: tranche.error };
  try {
    cloneTranche(sourceId, investmentId, tranche.value);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function addValuationAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const asOf = readDate(formData, "asOf");
  const price = readOptionalNumber(formData, "price");
  if (!asOf) return { error: "Enter the date this price applies to." };
  const future = notFuture(asOf, todayISO(), "The price date");
  if (future) return { error: future };
  if (!price.ok) return { error: price.error };
  if (price.value === null || price.value <= 0) return { error: "Enter a price above zero." };
  try {
    addValuation(investmentId, price.value, asOf);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function saveLatestNavAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const price = readOptionalNumber(formData, "price");
  if (!investmentId) return { error: "Select an investment." };
  if (!price.ok) return { error: price.error };
  if (price.value === null || price.value <= 0) return { error: "Enter a NAV above zero." };
  try {
    addValuation(investmentId, price.value, todayISO());
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  revalidatePath("/latest-navs");
  return saved();
}

export async function toggleInvestmentMarkAction(formData: FormData): Promise<void> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  if (!investmentId) throw new InputError("Select an investment.");
  toggleInvestmentMark(investmentId);
  revalidatePath("/", "layout");
}

export async function redeemAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const investmentId = readText(formData, "investmentId");
  const kind = readKind(readText(formData, "kind"));
  const date = readDate(formData, "date");
  if (!kind) return { error: "That investment could not be updated." };
  if (!date) return { error: "Enter a valid redemption date." };
  const future = notFuture(date, todayISO(), "The redemption date");
  if (future) return { error: future };
  try {
    if (kind === "fd") {
      if (formData.get("full") === "on") {
        redeemFd(investmentId, { date, cash: "all" });
      } else {
        const cash = readOptionalNumber(formData, "cash");
        if (!cash.ok) return { error: cash.error };
        if (cash.value === null || cash.value <= 0) return { error: "Enter the amount withdrawn." };
        redeemFd(investmentId, { date, cash: round(cash.value, 2) });
      }
    } else {
      const nav = readOptionalNumber(formData, "nav");
      const units = readOptionalNumber(formData, "units");
      const amount = readOptionalNumber(formData, "amount");
      if (!nav.ok) return { error: nav.error };
      if (!units.ok) return { error: units.error };
      if (!amount.ok) return { error: amount.error };
      if (nav.value === null) return { error: "Enter the redemption NAV." };
      const derived = unitsFromRedemption({ units: units.value, amount: amount.value, nav: nav.value });
      if (!derived.ok) return { error: derived.error };
      redeemSecurity(investmentId, { date, nav: nav.value, units: derived.units });
    }
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function deletePortfolioAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const id = readText(formData, "portfolioId");
  try {
    deletePortfolio(id);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  return saved();
}

export async function deleteInvestmentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const id = readText(formData, "investmentId");
  let portfolioId = "";
  try {
    portfolioId = deleteInvestment(id);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  if (readText(formData, "stay") === "1") return saved();
  refresh();
  redirect(`/portfolios/${portfolioId}`);
}

export async function deleteTrancheAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAuthenticated();
  const id = readText(formData, "trancheId");
  let destination = "";
  try {
    destination = deleteTranche(id);
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    throw error;
  }
  if (readText(formData, "stay") === "1" && destination.startsWith("/investments/")) return saved();
  refresh();
  redirect(destination);
}
