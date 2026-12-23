import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import { allocateFdRedemption, allocateSecurityRedemption, accruedFd, addDays, fdValueAt, todayISO } from "./calc";
import { normalizeNavHistoryUrl, parseLatestNav, parseNavHistory } from "./nav";
import { fetchYahooBatch, fetchYahooPrices, type YahooPrice } from "./yahoo-finance";
import type { ActivityItem, Kind, TrancheDraft } from "./types";

export class InputError extends Error {}

type PortfolioRow = { id: string; name: string; createdAt: string };
type InvestmentRow = {
  id: string;
  portfolioId: string;
  kind: Kind;
  name: string;
  ticker: string | null;
  exitRatePct: number;
  lockinDays: number;
  marked: boolean;
  createdAt: string;
};
type TrancheRow = {
  id: string;
  investmentId: string;
  portfolioId: string;
  startDate: string;
  amount: number;
  units: number | null;
  buyPrice: number | null;
  maturityDate: string | null;
  annualRatePct: number | null;
  createdAt: string;
};
type ValuationRow = {
  id: string;
  investmentId: string;
  price: number;
  asOf: string;
  source: "manual" | "integration" | "yahoo" | "existing";
  createdAt: string;
};
type AllocationRow = {
  id: string;
  redemptionId: string;
  trancheId: string;
  units: number;
  gross: number;
  exitLoad: number;
  net: number;
  redeemedOn: string;
};
type NavIntegrationRow = { id: string; investmentId: string; url: string; createdAt: string };

export type PortfolioState = {
  portfolios: PortfolioRow[];
  investments: InvestmentRow[];
  tranches: TrancheRow[];
  valuations: ValuationRow[];
  allocations: AllocationRow[];
  navIntegrations: NavIntegrationRow[];
  activity: ActivityItem[];
};

const globalForDb = globalThis as unknown as { portfolioDb?: DatabaseSync };

function databasePath() {
  const override = process.env.PORTFOLIO_DB;
  if (override) return override;
  const dir = path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "portfolio.sqlite");
}

function migrate(db: DatabaseSync) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS portfolios (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investments (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL REFERENCES portfolios(id),
      kind TEXT NOT NULL CHECK (kind IN ('mf', 'stock', 'etf', 'fd')),
      name TEXT NOT NULL,
      ticker TEXT,
      exit_rate_pct REAL NOT NULL DEFAULT 0,
      lockin_days INTEGER NOT NULL DEFAULT 0,
      marked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment_aliases (
      alias_id TEXT PRIMARY KEY,
      investment_id TEXT NOT NULL REFERENCES investments(id)
    );
    CREATE TABLE IF NOT EXISTS tranches (
      id TEXT PRIMARY KEY,
      investment_id TEXT NOT NULL REFERENCES investments(id),
      portfolio_id TEXT REFERENCES portfolios(id),
      start_date TEXT NOT NULL,
      amount REAL NOT NULL,
      units REAL,
      buy_price REAL,
      maturity_date TEXT,
      annual_rate_pct REAL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS valuations (
      id TEXT PRIMARY KEY,
      investment_id TEXT NOT NULL REFERENCES investments(id),
      price REAL NOT NULL,
      as_of TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'existing',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS market_prices (
      investment_id TEXT NOT NULL REFERENCES investments(id),
      price_date TEXT NOT NULL,
      open REAL,
      high REAL,
      low REAL,
      close REAL NOT NULL,
      adj_close REAL,
      volume REAL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (investment_id, price_date)
    );
    CREATE TABLE IF NOT EXISTS yahoo_sync_state (
      investment_id TEXT PRIMARY KEY REFERENCES investments(id),
      attempted_on TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS redemptions (
      id TEXT PRIMARY KEY,
      investment_id TEXT NOT NULL REFERENCES investments(id),
      redeemed_on TEXT NOT NULL,
      nav REAL,
      units REAL,
      gross_amount REAL NOT NULL,
      exit_load REAL NOT NULL,
      net_amount REAL NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS redemption_allocations (
      id TEXT PRIMARY KEY,
      redemption_id TEXT NOT NULL REFERENCES redemptions(id),
      tranche_id TEXT NOT NULL REFERENCES tranches(id),
      units REAL NOT NULL,
      gross_amount REAL NOT NULL,
      exit_load REAL NOT NULL,
      net_amount REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS nav_integrations (
      id TEXT PRIMARY KEY,
      investment_id TEXT NOT NULL UNIQUE REFERENCES investments(id),
      url TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS nav_prices (
      investment_id TEXT NOT NULL REFERENCES investments(id),
      price_date TEXT NOT NULL,
      nav REAL NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (investment_id, price_date)
    );
    CREATE TABLE IF NOT EXISTS nav_sync_state (
      investment_id TEXT PRIMARY KEY REFERENCES investments(id),
      attempted_on TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment_history_cache (
      investment_id TEXT NOT NULL REFERENCES investments(id),
      price_date TEXT NOT NULL,
      nav REAL,
      market_value REAL NOT NULL,
      invested_value REAL NOT NULL,
      PRIMARY KEY (investment_id, price_date)
    );
    CREATE TABLE IF NOT EXISTS portfolio_history_cache (
      price_date TEXT PRIMARY KEY,
      market_value REAL NOT NULL,
      invested_value REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auth_account (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      passcode_salt TEXT NOT NULL,
      passcode_hash TEXT NOT NULL,
      security_question TEXT NOT NULL,
      security_salt TEXT NOT NULL,
      security_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auth_sessions (
      session_hash TEXT PRIMARY KEY,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auth_attempts (
      id INTEGER PRIMARY KEY,
      attempted_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      occurred_on TEXT NOT NULL,
      portfolio_id TEXT,
      investment_id TEXT,
      tranche_id TEXT,
      amount_in REAL,
      amount_out REAL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS activity_fd_maturity
      ON activity(tranche_id, type) WHERE type = 'fd.matured';
  `);
  const trancheColumns = db.prepare(`PRAGMA table_info(tranches)`).all();
  if (!trancheColumns.some((column) => text(column.name) === "portfolio_id")) {
    db.exec(`ALTER TABLE tranches ADD COLUMN portfolio_id TEXT REFERENCES portfolios(id)`);
  }
  db.exec(`UPDATE tranches
           SET portfolio_id = (SELECT portfolio_id FROM investments WHERE investments.id = tranches.investment_id)
           WHERE portfolio_id IS NULL`);
  const valuationColumns = db.prepare(`PRAGMA table_info(valuations)`).all();
  if (!valuationColumns.some((column) => text(column.name) === "source")) {
    db.exec(`ALTER TABLE valuations ADD COLUMN source TEXT NOT NULL DEFAULT 'existing'`);
  }
  const investmentColumns = db.prepare(`PRAGMA table_info(investments)`).all();
  if (!investmentColumns.some((column) => text(column.name) === "marked")) {
    db.exec(`ALTER TABLE investments ADD COLUMN marked INTEGER NOT NULL DEFAULT 0`);
  }
  mergeDuplicateInvestments(db);
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS investments_identity
      ON investments(kind, lower(trim(name)));
    CREATE INDEX IF NOT EXISTS tranches_portfolio ON tranches(portfolio_id);
  `);
  const navUrls = db.prepare(`SELECT id, url FROM nav_integrations`).all();
  const updateNavUrl = db.prepare(`UPDATE nav_integrations SET url = ? WHERE id = ?`);
  for (const row of navUrls) {
    const url = text(row.url);
    const historyUrl = normalizeNavHistoryUrl(url);
    if (historyUrl !== url) updateNavUrl.run(historyUrl, text(row.id));
  }
}

function mergeDuplicateInvestments(db: DatabaseSync) {
  const investments = db
    .prepare(
      `SELECT id, kind, name, marked FROM investments
       ORDER BY created_at, id`,
    )
    .all();
  const canonicalByIdentity = new Map<string, string>();
  const duplicateIds: { duplicateId: string; canonicalId: string }[] = [];
  for (const row of investments) {
    const identity = `${text(row.kind)}\u0000${text(row.name).trim().toLowerCase()}`;
    const id = text(row.id);
    const canonicalId = canonicalByIdentity.get(identity);
    if (canonicalId) duplicateIds.push({ duplicateId: id, canonicalId });
    else canonicalByIdentity.set(identity, id);
  }
  if (!duplicateIds.length) {
    db.exec(`UPDATE investments SET name = trim(name)`);
    return;
  }
  db.exec("BEGIN");
  try {
    const remapTranches = db.prepare(`UPDATE tranches SET investment_id = ? WHERE investment_id = ?`);
    const remapValuations = db.prepare(`UPDATE valuations SET investment_id = ? WHERE investment_id = ?`);
    const remapRedemptions = db.prepare(`UPDATE redemptions SET investment_id = ? WHERE investment_id = ?`);
    const remapActivity = db.prepare(
      `UPDATE activity SET investment_id = ? WHERE investment_id = ?`,
    );
    for (const { duplicateId, canonicalId } of duplicateIds) {
      const navs = db
        .prepare(
          `SELECT id, url, created_at FROM nav_integrations
           WHERE investment_id IN (?, ?) ORDER BY created_at DESC, id DESC`,
        )
        .all(canonicalId, duplicateId);
      db.prepare(
        `INSERT OR IGNORE INTO market_prices (
          investment_id, price_date, open, high, low, close, adj_close, volume, updated_at
        )
        SELECT ?, price_date, open, high, low, close, adj_close, volume, updated_at
        FROM market_prices WHERE investment_id = ?`,
      ).run(canonicalId, duplicateId);
      db.prepare(`DELETE FROM market_prices WHERE investment_id = ?`).run(duplicateId);
      db.prepare(
        `INSERT OR IGNORE INTO nav_prices (investment_id, price_date, nav, updated_at)
         SELECT ?, price_date, nav, updated_at FROM nav_prices WHERE investment_id = ?`,
      ).run(canonicalId, duplicateId);
      db.prepare(`DELETE FROM nav_prices WHERE investment_id = ?`).run(duplicateId);
      db.prepare(
        `INSERT INTO nav_sync_state (investment_id, attempted_on)
         SELECT ?, MAX(attempted_on) FROM nav_sync_state WHERE investment_id = ?
         HAVING COUNT(*) > 0
         ON CONFLICT(investment_id) DO UPDATE SET attempted_on = MAX(attempted_on, excluded.attempted_on)`,
      ).run(canonicalId, duplicateId);
      db.prepare(`DELETE FROM nav_sync_state WHERE investment_id = ?`).run(duplicateId);
      db.prepare(
        `INSERT INTO yahoo_sync_state (investment_id, attempted_on)
         SELECT ?, MAX(attempted_on) FROM yahoo_sync_state WHERE investment_id = ?
         HAVING COUNT(*) > 0
         ON CONFLICT(investment_id) DO UPDATE SET attempted_on = MAX(attempted_on, excluded.attempted_on)`,
      ).run(canonicalId, duplicateId);
      db.prepare(`DELETE FROM yahoo_sync_state WHERE investment_id = ?`).run(duplicateId);
      db.prepare(`DELETE FROM nav_sync_state WHERE investment_id = ?`).run(duplicateId);
      db.prepare(
        `UPDATE investments SET ticker = COALESCE(NULLIF(ticker, ''), (SELECT ticker FROM investments WHERE id = ?))
         WHERE id = ?`,
      ).run(duplicateId, canonicalId);
      if (num(db.prepare(`SELECT marked FROM investments WHERE id = ?`).get(duplicateId)?.marked) === 1) {
        db.prepare(`UPDATE investments SET marked = 1 WHERE id = ?`).run(canonicalId);
      }
      remapTranches.run(canonicalId, duplicateId);
      remapValuations.run(canonicalId, duplicateId);
      remapRedemptions.run(canonicalId, duplicateId);
      remapActivity.run(canonicalId, duplicateId);
      db.prepare(`INSERT OR REPLACE INTO investment_aliases (alias_id, investment_id) VALUES (?, ?)`)
        .run(duplicateId, canonicalId);
      db.prepare(`UPDATE investment_aliases SET investment_id = ? WHERE investment_id = ?`)
        .run(canonicalId, duplicateId);
      if (navs.length) {
        db.prepare(`DELETE FROM nav_integrations WHERE investment_id IN (?, ?)`).run(canonicalId, duplicateId);
        const latest = navs[0];
        db.prepare(
          `INSERT INTO nav_integrations (id, investment_id, url, created_at) VALUES (?, ?, ?, ?)`,
        ).run(text(latest.id), canonicalId, text(latest.url), text(latest.created_at));
      }
      db.prepare(`DELETE FROM investments WHERE id = ?`).run(duplicateId);
    }
    db.exec(`UPDATE investments SET name = trim(name)`);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getDb() {
  if (!globalForDb.portfolioDb) {
    const db = new DatabaseSync(databasePath());
    try {
      db.exec("PRAGMA journal_mode = WAL");
      db.exec("PRAGMA synchronous = NORMAL");
    } catch {
      // The file can already be open in another process. Writes still commit.
    }
    migrate(db);
    globalForDb.portfolioDb = db;
  }
  return globalForDb.portfolioDb;
}

function transaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function invalidateHistoryCache(investmentId?: string, fromDate?: string) {
  const db = getDb();
  if (investmentId) {
    const id = resolveInvestmentId(investmentId);
    if (fromDate) {
      db.prepare(`DELETE FROM investment_history_cache WHERE investment_id = ? AND price_date >= ?`).run(id, fromDate);
    } else {
      db.prepare(`DELETE FROM investment_history_cache WHERE investment_id = ?`).run(id);
    }
  } else if (fromDate) {
    db.prepare(`DELETE FROM investment_history_cache WHERE price_date >= ?`).run(fromDate);
  } else {
    db.prepare(`DELETE FROM investment_history_cache`).run();
  }
  if (fromDate) db.prepare(`DELETE FROM portfolio_history_cache WHERE price_date >= ?`).run(fromDate);
  else db.prepare(`DELETE FROM portfolio_history_cache`).run();
}

export function getCachedInvestmentHistory(investmentId: string, start: string, end: string) {
  const id = resolveInvestmentId(investmentId);
  return getDb()
    .prepare(
      `SELECT price_date AS date, nav, market_value AS marketValue, invested_value AS investedValue
       FROM investment_history_cache WHERE investment_id = ? AND price_date BETWEEN ? AND ?
       ORDER BY price_date`,
    )
    .all(id, start, end)
    .map((row) => {
      const marketValue = num(row.marketValue);
      const investedValue = num(row.investedValue);
      return {
        date: text(row.date),
        nav: maybeNum(row.nav),
        marketValue,
        investedValue,
        profitLoss: Math.round((marketValue - investedValue) * 100) / 100,
      };
    });
}

export function saveCachedInvestmentHistory(investmentId: string, points: {
  date: string;
  nav: number | null;
  marketValue: number;
  investedValue: number;
}[]) {
  if (!points.length) return;
  const id = resolveInvestmentId(investmentId);
  const insert = getDb().prepare(
    `INSERT INTO investment_history_cache (investment_id, price_date, nav, market_value, invested_value)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(investment_id, price_date) DO UPDATE SET
       nav = excluded.nav, market_value = excluded.market_value, invested_value = excluded.invested_value`,
  );
  transaction(() => {
    for (const point of points) {
      insert.run(id, point.date, point.nav, point.marketValue, point.investedValue);
    }
  });
}

export function getCachedPortfolioHistory(start: string, end: string) {
  return getDb()
    .prepare(
      `SELECT price_date AS date, market_value AS marketValue, invested_value AS investedValue
       FROM portfolio_history_cache WHERE price_date BETWEEN ? AND ? ORDER BY price_date`,
    )
    .all(start, end)
    .map((row) => {
      const marketValue = num(row.marketValue);
      const investedValue = num(row.investedValue);
      return {
        date: text(row.date),
        nav: null,
        marketValue,
        investedValue,
        profitLoss: Math.round((marketValue - investedValue) * 100) / 100,
      };
    });
}

export function saveCachedPortfolioHistory(points: {
  date: string;
  nav?: number | null;
  marketValue: number;
  investedValue: number;
}[]) {
  if (!points.length) return;
  const insert = getDb().prepare(
    `INSERT INTO portfolio_history_cache (price_date, market_value, invested_value)
     VALUES (?, ?, ?)
     ON CONFLICT(price_date) DO UPDATE SET
       market_value = excluded.market_value, invested_value = excluded.invested_value`,
  );
  transaction(() => {
    for (const point of points) insert.run(point.date, point.marketValue, point.investedValue);
  });
}

function text(value: SQLOutputValue | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

function maybeText(value: SQLOutputValue | undefined): string | null {
  return value === null || value === undefined ? null : String(value);
}

function num(value: SQLOutputValue | undefined): number {
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value.trim()) return Number(value);
  return 0;
}

function maybeNum(value: SQLOutputValue | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  return num(value);
}

function log(entry: {
  type: string;
  occurredOn: string;
  portfolioId?: string | null;
  investmentId?: string | null;
  trancheId?: string | null;
  amountIn?: number | null;
  amountOut?: number | null;
  summary: string;
}) {
  getDb()
    .prepare(
      `INSERT INTO activity (
        id, type, occurred_on, portfolio_id, investment_id, tranche_id,
        amount_in, amount_out, summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      crypto.randomUUID(),
      entry.type,
      entry.occurredOn,
      entry.portfolioId ?? null,
      entry.investmentId ?? null,
      entry.trancheId ?? null,
      entry.amountIn ?? null,
      entry.amountOut ?? null,
      entry.summary,
      new Date().toISOString(),
    );
}

export function loadState(): PortfolioState {
  const db = getDb();
  const portfolios = db
    .prepare(`SELECT id, name, created_at FROM portfolios ORDER BY created_at`)
    .all()
    .map((row) => ({ id: text(row.id), name: text(row.name), createdAt: text(row.created_at) }));
  const investments = db
    .prepare(
      `SELECT id, portfolio_id, kind, name, ticker, exit_rate_pct, lockin_days, marked, created_at
       FROM investments ORDER BY created_at`,
    )
    .all()
    .map((row) => ({
      id: text(row.id),
      portfolioId: text(row.portfolio_id),
      kind: text(row.kind) as Kind,
      name: text(row.name),
      ticker: maybeText(row.ticker),
      exitRatePct: num(row.exit_rate_pct),
      lockinDays: num(row.lockin_days),
      marked: num(row.marked) === 1,
      createdAt: text(row.created_at),
    }));
  const tranches = db
    .prepare(
      `SELECT id, investment_id, portfolio_id, start_date, amount, units, buy_price, maturity_date, annual_rate_pct, created_at
       FROM tranches ORDER BY start_date, created_at`,
    )
    .all()
    .map((row) => ({
      id: text(row.id),
      investmentId: text(row.investment_id),
      portfolioId: text(row.portfolio_id),
      startDate: text(row.start_date),
      amount: num(row.amount),
      units: maybeNum(row.units),
      buyPrice: maybeNum(row.buy_price),
      maturityDate: maybeText(row.maturity_date),
      annualRatePct: maybeNum(row.annual_rate_pct),
      createdAt: text(row.created_at),
    }));
  const valuations = db
    .prepare(`SELECT id, investment_id, price, as_of, source, created_at FROM valuations ORDER BY as_of, created_at`)
    .all()
    .map((row) => ({
      id: text(row.id),
      investmentId: text(row.investment_id),
      price: num(row.price),
      asOf: text(row.as_of),
      source:
        text(row.source) === "integration"
          ? "integration" as const
          : text(row.source) === "yahoo"
            ? "yahoo" as const
          : text(row.source) === "manual"
              ? "manual" as const
              : "existing" as const,
      createdAt: text(row.created_at),
    }));
  const allocations = db
    .prepare(
      `SELECT a.id, a.redemption_id, a.tranche_id, a.units, a.gross_amount, a.exit_load, a.net_amount, r.redeemed_on
       FROM redemption_allocations a
       JOIN redemptions r ON r.id = a.redemption_id
       ORDER BY r.redeemed_on, a.id`,
    )
    .all()
    .map((row) => ({
      id: text(row.id),
      redemptionId: text(row.redemption_id),
      trancheId: text(row.tranche_id),
      units: num(row.units),
      gross: num(row.gross_amount),
      exitLoad: num(row.exit_load),
      net: num(row.net_amount),
      redeemedOn: text(row.redeemed_on),
    }));
  const navIntegrations = db
    .prepare(`SELECT id, investment_id, url, created_at FROM nav_integrations ORDER BY created_at`)
    .all()
    .map((row) => ({
      id: text(row.id),
      investmentId: text(row.investment_id),
      url: normalizeNavHistoryUrl(text(row.url)),
      createdAt: text(row.created_at),
    }));
  const activity = db
    .prepare(
      `SELECT id, type, occurred_on, portfolio_id, investment_id, tranche_id, amount_in, amount_out, summary
       FROM activity ORDER BY occurred_on DESC, created_at DESC`,
    )
    .all()
    .map((row) => ({
      id: text(row.id),
      type: text(row.type),
      occurredOn: text(row.occurred_on),
      summary: text(row.summary),
      amountIn: maybeNum(row.amount_in),
      amountOut: maybeNum(row.amount_out),
      portfolioId: maybeText(row.portfolio_id),
      investmentId: maybeText(row.investment_id),
      trancheId: maybeText(row.tranche_id),
    }));
  return { portfolios, investments, tranches, valuations, allocations, navIntegrations, activity };
}

export function resolveInvestmentId(id: string): string {
  const alias = getDb().prepare(`SELECT investment_id FROM investment_aliases WHERE alias_id = ?`).get(id);
  return alias ? text(alias.investment_id) : id;
}

export function toggleInvestmentMark(investmentId: string): boolean {
  const id = resolveInvestmentId(investmentId);
  const db = getDb();
  const current = db.prepare(`SELECT marked FROM investments WHERE id = ?`).get(id);
  if (!current) throw new InputError("That investment was not found.");
  const marked = num(current.marked) !== 1;
  db.prepare(`UPDATE investments SET marked = ? WHERE id = ?`).run(marked ? 1 : 0, id);
  return marked;
}

function validateYahooTicker(value: string) {
  const ticker = value.trim().toUpperCase();
  if (!ticker || !/^[A-Z0-9.^=_-]{1,32}$/.test(ticker)) {
    throw new InputError("Enter a Yahoo Finance ticker such as RELIANCE.NS, RELIANCE.BO, or AAPL.");
  }
  return ticker;
}

export async function testYahooTicker(ticker: string) {
  const normalized = validateYahooTicker(ticker);
  const prices = await fetchYahooPrices(normalized, { period: "5d" });
  const latest = prices.at(-1);
  if (!latest) throw new InputError(`Yahoo Finance returned no recent daily prices for ${normalized}. Check the ticker and exchange suffix.`);
  return { ticker: normalized, price: latest };
}

export function saveYahooTicker(investmentId: string, value: string) {
  const id = resolveInvestmentId(investmentId);
  const state = loadState();
  const investment = state.investments.find((item) => item.id === id);
  if (!investment) throw new InputError("That investment was not found.");
  if (investment.kind !== "stock" && investment.kind !== "etf") {
    throw new InputError("Yahoo Finance tickers can only be saved for stocks and ETFs.");
  }
  const ticker = validateYahooTicker(value);
  if (investment.ticker?.toUpperCase() !== ticker) {
    transaction(() => {
      getDb().prepare(`DELETE FROM market_prices WHERE investment_id = ?`).run(id);
      getDb().prepare(`DELETE FROM valuations WHERE investment_id = ? AND source = 'yahoo'`).run(id);
      getDb().prepare(`DELETE FROM yahoo_sync_state WHERE investment_id = ?`).run(id);
      getDb().prepare(`UPDATE investments SET ticker = ? WHERE id = ?`).run(ticker, id);
      invalidateHistoryCache(id);
      log({
        type: "investment.ticker.updated",
        occurredOn: todayISO(),
        portfolioId: investment.portfolioId,
        investmentId: id,
        summary: `Set Yahoo Finance ticker ${ticker} for ${investment.name}.`,
      });
    });
    return;
  }
  log({
    type: "investment.ticker.updated",
    occurredOn: todayISO(),
    portfolioId: investment.portfolioId,
    investmentId: id,
    summary: `Set Yahoo Finance ticker ${ticker} for ${investment.name}.`,
  });
}

export function upsertYahooPrices(investmentId: string, prices: YahooPrice[]) {
  const id = resolveInvestmentId(investmentId);
  const state = loadState();
  const investment = state.investments.find((item) => item.id === id);
  if (!investment) throw new InputError("That investment was not found.");
  if (investment.kind !== "stock" && investment.kind !== "etf") {
    throw new InputError("Historical Yahoo Finance prices can only be stored for stocks and ETFs.");
  }
  const upsert = getDb().prepare(
    `INSERT INTO market_prices (
      investment_id, price_date, open, high, low, close, adj_close, volume, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(investment_id, price_date) DO UPDATE SET
      open = excluded.open,
      high = excluded.high,
      low = excluded.low,
      close = excluded.close,
      adj_close = excluded.adj_close,
      volume = excluded.volume,
      updated_at = excluded.updated_at
    WHERE market_prices.open IS NOT excluded.open
       OR market_prices.high IS NOT excluded.high
       OR market_prices.low IS NOT excluded.low
       OR market_prices.close IS NOT excluded.close
       OR market_prices.adj_close IS NOT excluded.adj_close
       OR market_prices.volume IS NOT excluded.volume`,
  );
  const now = new Date().toISOString();
  let changedFrom: string | null = null;
  transaction(() => {
    for (const price of prices) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(price.date) || !Number.isFinite(price.close) || price.close <= 0) {
        throw new InputError("Yahoo Finance returned an invalid price row.");
      }
      const result = upsert.run(
        id,
        price.date,
        price.open,
        price.high,
        price.low,
        price.close,
        price.adjClose,
        price.volume,
        now,
      );
      if (Number(result.changes) > 0 && (!changedFrom || price.date < changedFrom)) changedFrom = price.date;
    }

    const latest = prices.reduce<YahooPrice | null>(
      (current, price) => (!current || price.date > current.date ? price : current),
      null,
    );
    if (latest) {
      const existing = getDb()
        .prepare(`SELECT id, source FROM valuations WHERE investment_id = ? AND as_of = ? ORDER BY created_at DESC LIMIT 1`)
        .get(id, latest.date);
      if (!existing || text(existing.source) === "yahoo") {
        if (existing) {
          getDb()
            .prepare(`UPDATE valuations SET price = ?, source = 'yahoo', created_at = ? WHERE id = ?`)
            .run(latest.close, now, text(existing.id));
        } else {
          getDb()
            .prepare(`INSERT INTO valuations (id, investment_id, price, as_of, source, created_at) VALUES (?, ?, ?, ?, 'yahoo', ?)`)
            .run(crypto.randomUUID(), id, latest.close, latest.date, now);
        }
      }
    }
  });
  if (changedFrom) invalidateHistoryCache(id, changedFrom);
}

export async function syncYahooMarketPrices(force = false) {
  const state = loadState();
  const today = todayISO();
  const eligible = state.investments.filter(
    (investment) =>
      (investment.kind === "stock" || investment.kind === "etf") &&
      investment.ticker &&
      /^[A-Z0-9.^=_-]{1,32}$/i.test(investment.ticker) &&
      (force ||
        text(
          getDb()
            .prepare(`SELECT attempted_on FROM yahoo_sync_state WHERE investment_id = ?`)
            .get(investment.id)?.attempted_on,
        ) !== today),
  );
  const byTicker = new Map<string, typeof eligible>();
  for (const investment of eligible) {
    const ticker = investment.ticker!.trim().toUpperCase();
    byTicker.set(ticker, [...(byTicker.get(ticker) ?? []), investment]);
  }
  if (!byTicker.size) return { tickers: 0, prices: 0, errors: [] as string[] };

  const tickers = [...byTicker.entries()].map(([ticker, investments]) => {
    const starts = investments
      .map((investment) =>
        text(
          getDb()
            .prepare(`SELECT MAX(price_date) AS last_date FROM market_prices WHERE investment_id = ?`)
            .get(investment.id)?.last_date,
        ),
      )
      .filter(Boolean)
      .map((lastDate) => addDays(lastDate, 1));
    return { ticker, start: starts.length ? starts.sort()[0] : undefined };
  });

  const errors: string[] = [];
  let fetched = 0;
  const upsertAttempt = getDb().prepare(
    `INSERT INTO yahoo_sync_state (investment_id, attempted_on) VALUES (?, ?)
     ON CONFLICT(investment_id) DO UPDATE SET attempted_on = excluded.attempted_on`,
  );
  transaction(() => {
    for (const investment of eligible) upsertAttempt.run(investment.id, today);
  });
  try {
    const results = await fetchYahooBatch(tickers);
    for (const result of results) {
      const matches = byTicker.get(result.ticker.toUpperCase()) ?? [];
      if (result.error) {
        errors.push(`${result.ticker}: ${result.error}`);
        console.warn(`Yahoo Finance sync failed for ${result.ticker}: ${result.error}`);
        continue;
      }
      for (const investment of matches) {
        try {
          upsertYahooPrices(investment.id, result.prices);
          fetched += result.prices.length;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          errors.push(`${result.ticker}: ${message}`);
          console.error(`Unable to save Yahoo Finance prices for ${result.ticker}: ${message}`);
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    errors.push(message);
    console.error(`Yahoo Finance synchronization failed: ${message}`);
  }
  return { tickers: byTicker.size, prices: fetched, errors };
}

export function yahooTickerForInvestment(investmentId: string) {
  const id = resolveInvestmentId(investmentId);
  const row = getDb()
    .prepare(`SELECT id, kind, ticker FROM investments WHERE id = ?`)
    .get(id);
  if (!row) throw new InputError("That investment was not found.");
  if (text(row.kind) !== "stock" && text(row.kind) !== "etf") {
    throw new InputError("Yahoo Finance prices are only available for stocks and ETFs.");
  }
  const ticker = maybeText(row.ticker);
  if (!ticker) throw new InputError("Set a Yahoo Finance ticker for this investment first.");
  return { id: text(row.id), ticker };
}

export function getYahooPriceHistory(investmentId: string, options: { start?: string; end?: string; limit?: number } = {}) {
  const { id } = yahooTickerForInvestment(investmentId);
  const limit = Math.max(1, Math.min(10_000, Math.floor(options.limit ?? 5_000)));
  const clauses = ["investment_id = ?"];
  const params: (string | number)[] = [id];
  if (options.start) {
    clauses.push("price_date >= ?");
    params.push(options.start);
  }
  if (options.end) {
    clauses.push("price_date <= ?");
    params.push(options.end);
  }
  params.push(limit);
  return getDb()
    .prepare(
      `SELECT price_date AS date, open, high, low, close, adj_close AS adjClose, volume
       FROM market_prices WHERE ${clauses.join(" AND ")} ORDER BY price_date DESC LIMIT ?`,
    )
    .all(...params)
    .reverse()
    .map((row) => ({
      date: text(row.date),
      open: maybeNum(row.open),
      high: maybeNum(row.high),
      low: maybeNum(row.low),
      close: num(row.close),
      adjClose: maybeNum(row.adjClose),
      volume: maybeNum(row.volume),
    }));
}

export function getLatestYahooPrice(investmentId: string) {
  const { id, ticker } = yahooTickerForInvestment(investmentId);
  const price = getDb()
    .prepare(
      `SELECT price_date AS date, open, high, low, close, adj_close AS adjClose, volume
       FROM market_prices WHERE investment_id = ? ORDER BY price_date DESC LIMIT 1`,
    )
    .get(id);
  return { ticker, price: price ?? null };
}

export function createPortfolio(name: string): string {
  const id = crypto.randomUUID();
  transaction(() => {
    getDb().prepare(`INSERT INTO portfolios (id, name, created_at) VALUES (?, ?, ?)`).run(id, name, new Date().toISOString());
    log({
      type: "portfolio.created",
      occurredOn: todayISO(),
      portfolioId: id,
      summary: `Created portfolio ${name}.`,
    });
  });
  return id;
}

export function saveNavIntegration(investmentId: string, url: string | null) {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === investmentId);
  if (!investment) throw new InputError("That investment was not found.");
  const trimmed = url?.trim() ?? "";
  if (!trimmed) {
    transaction(() => {
      getDb().prepare(`DELETE FROM nav_integrations WHERE investment_id = ?`).run(investmentId);
      getDb().prepare(`DELETE FROM nav_prices WHERE investment_id = ?`).run(investmentId);
      getDb().prepare(`DELETE FROM nav_sync_state WHERE investment_id = ?`).run(investmentId);
    });
    invalidateHistoryCache(investmentId);
    return;
  }
  try {
    const parsed = new URL(trimmed);
    if (!parsed.protocol.startsWith("http")) throw new Error("Invalid protocol");
    const historyUrl = normalizeNavHistoryUrl(parsed.toString());
    const existingUrl = state.navIntegrations.find((item) => item.investmentId === investmentId)?.url;
    transaction(() => {
      if (existingUrl && normalizeNavHistoryUrl(existingUrl) !== historyUrl) {
        getDb().prepare(`DELETE FROM nav_prices WHERE investment_id = ?`).run(investmentId);
        getDb().prepare(`DELETE FROM valuations WHERE investment_id = ? AND source = 'integration'`).run(investmentId);
      }
      getDb()
        .prepare(
          `INSERT INTO nav_integrations (id, investment_id, url, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(investment_id) DO UPDATE SET url = excluded.url, created_at = excluded.created_at`,
        )
        .run(crypto.randomUUID(), investmentId, historyUrl, new Date().toISOString());
      getDb().prepare(`DELETE FROM nav_sync_state WHERE investment_id = ?`).run(investmentId);
    });
    if (!existingUrl || normalizeNavHistoryUrl(existingUrl) !== historyUrl) invalidateHistoryCache(investmentId);
  } catch {
    throw new InputError("Enter a valid http or https URL.");
  }
}

export async function syncLatestNavIntegrations(force = false) {
  const state = loadState();
  const today = todayISO();
  const pending = state.navIntegrations.filter((integration) => {
    const investment = state.investments.find((item) => item.id === integration.investmentId);
    if (!investment || investment.kind !== "mf") return false;
    if (!force) {
      const lastAttempt = getDb()
        .prepare(`SELECT attempted_on FROM nav_sync_state WHERE investment_id = ?`)
        .get(investment.id);
      if (text(lastAttempt?.attempted_on) === today) return false;
    }
    return true;
  });
  let cursor = 0;
  const workers = Array.from({ length: Math.min(5, pending.length) }, async () => {
    while (cursor < pending.length) {
      const integration = pending[cursor++];
      const investment = state.investments.find((item) => item.id === integration.investmentId);
      if (!investment) continue;
      try {
        const response = await fetch(normalizeNavHistoryUrl(integration.url), {
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) {
          console.warn(`NAV history fetch failed for ${investment.name}: HTTP ${response.status}`);
          continue;
        }
        const payload = await response.json();
        const history = parseNavHistory(payload);
        const latest = history.at(-1) ?? parseLatestNav(payload);
        if (!latest) {
          console.warn(`NAV history response contained no valid data for ${investment.name}`);
          continue;
        }
        const now = new Date().toISOString();
        let changedFrom: string | null = null;
        transaction(() => {
          const upsert = getDb().prepare(
            `INSERT INTO nav_prices (investment_id, price_date, nav, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(investment_id, price_date) DO UPDATE SET
               nav = excluded.nav,
               updated_at = excluded.updated_at
             WHERE nav_prices.nav IS NOT excluded.nav`,
          );
          for (const price of history.length ? history : [latest]) {
            const result = upsert.run(investment.id, price.date, price.nav, now);
            if (Number(result.changes) > 0 && (!changedFrom || price.date < changedFrom)) changedFrom = price.date;
          }
          getDb()
            .prepare(
              `INSERT INTO nav_sync_state (investment_id, attempted_on) VALUES (?, ?)
               ON CONFLICT(investment_id) DO UPDATE SET attempted_on = excluded.attempted_on`,
            )
            .run(investment.id, today);
        });
        if (changedFrom) invalidateHistoryCache(investment.id, changedFrom);
        const sameDate = state.valuations.filter(
          (valuation) => valuation.investmentId === integration.investmentId && valuation.asOf === latest.date,
        );
        if (sameDate.some((valuation) => valuation.source !== "integration")) continue;
        const existingIntegration = sameDate.find((valuation) => valuation.source === "integration");
        transaction(() => {
          if (existingIntegration) {
            getDb()
              .prepare(`UPDATE valuations SET price = ?, source = 'integration', created_at = ? WHERE id = ?`)
              .run(latest.nav, now, existingIntegration.id);
          } else {
            getDb()
              .prepare(`INSERT INTO valuations (id, investment_id, price, as_of, source, created_at) VALUES (?, ?, ?, ?, 'integration', ?)`)
              .run(crypto.randomUUID(), integration.investmentId, latest.nav, latest.date, now);
          }
        });
        if (changedFrom) invalidateHistoryCache(investment.id, changedFrom);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`Unable to sync NAV history for ${investment.name}: ${message}`);
      }
    }
  });
  await Promise.all(workers);
}

export function getStoredNavPriceHistory(
  investmentId: string,
  options: { start?: string; end?: string } = {},
) {
  const id = resolveInvestmentId(investmentId);
  const clauses = ["investment_id = ?"];
  const params: string[] = [id];
  if (options.start) {
    clauses.push("price_date >= ?");
    params.push(options.start);
  }
  if (options.end) {
    clauses.push("price_date <= ?");
    params.push(options.end);
  }
  return getDb()
    .prepare(
      `SELECT price_date AS date, nav FROM nav_prices
       WHERE ${clauses.join(" AND ")} ORDER BY price_date`,
    )
    .all(...params)
    .map((row) => ({ date: text(row.date), nav: num(row.nav) }));
}

export function renamePortfolio(id: string, name: string) {
  const state = loadState();
  const portfolio = state.portfolios.find((item) => item.id === id);
  if (!portfolio) throw new InputError("That portfolio was not found.");
  if (portfolio.name === name) return;
  transaction(() => {
    getDb().prepare(`UPDATE portfolios SET name = ? WHERE id = ?`).run(name, id);
    log({
      type: "portfolio.renamed",
      occurredOn: todayISO(),
      portfolioId: id,
      summary: `Renamed portfolio ${portfolio.name} to ${name}.`,
    });
  });
}

function insertTranche(investmentId: string, portfolioId: string, draft: TrancheDraft): string {
  const id = crypto.randomUUID();
  getDb()
    .prepare(
      `INSERT INTO tranches (
        id, investment_id, portfolio_id, start_date, amount, units, buy_price, maturity_date, annual_rate_pct, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      investmentId,
      portfolioId,
      draft.startDate,
      draft.amount,
      draft.units,
      draft.buyPrice,
      draft.maturityDate,
      draft.annualRatePct,
      new Date().toISOString(),
    );
  return id;
}

export function createInvestment(input: {
  portfolioId: string;
  kind: Kind;
  name: string;
  ticker: string | null;
  exitRatePct: number;
  lockinDays: number;
  tranche: TrancheDraft;
}): string {
  const portfolio = loadState().portfolios.find((item) => item.id === input.portfolioId);
  if (!portfolio) throw new InputError("That portfolio was not found.");
  const cleanedName = input.name.trim();
  if (!cleanedName) throw new InputError("Investment name cannot be empty.");
  const db = getDb();
  const existing = db
    .prepare(`SELECT id FROM investments WHERE kind = ? AND lower(trim(name)) = lower(trim(?))`)
    .get(input.kind, cleanedName);
  const investmentId = existing ? text(existing.id) : crypto.randomUUID();
  transaction(() => {
    if (!existing) {
      getDb()
        .prepare(
          `INSERT INTO investments (
            id, portfolio_id, kind, name, ticker, exit_rate_pct, lockin_days, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          investmentId,
          input.portfolioId,
          input.kind,
          cleanedName,
          input.ticker,
          input.exitRatePct,
          input.lockinDays,
          new Date().toISOString(),
        );
    }
    const trancheId = insertTranche(investmentId, input.portfolioId, input.tranche);
    const label = input.ticker ? `${input.ticker} · ${cleanedName}` : cleanedName;
    if (!existing) {
      log({
        type: "investment.created",
        occurredOn: input.tranche.startDate,
        portfolioId: input.portfolioId,
        investmentId,
        summary: `Added ${kindName(input.kind)} ${label} to ${portfolio.name}.`,
      });
    }
    log({
      type: "tranche.added",
      occurredOn: input.tranche.startDate,
      portfolioId: input.portfolioId,
      investmentId,
      trancheId,
      amountIn: input.tranche.amount,
      summary: trancheSummary(label, input.kind, input.tranche),
    });
  });
  invalidateHistoryCache(investmentId, input.tranche.startDate);
  return investmentId;
}

function writeTranche(id: string, investmentId: string, portfolioId: string, draft: TrancheDraft, createdAt: string) {
  getDb()
    .prepare(
      `INSERT INTO tranches (
        id, investment_id, portfolio_id, start_date, amount, units, buy_price, maturity_date, annual_rate_pct, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, investmentId, portfolioId, draft.startDate, draft.amount, draft.units, draft.buyPrice, draft.maturityDate, draft.annualRatePct, createdAt);
}

function replaceTranche(id: string, draft: TrancheDraft) {
  getDb()
    .prepare(
      `UPDATE tranches
       SET start_date = ?, amount = ?, units = ?, buy_price = ?, maturity_date = ?, annual_rate_pct = ?
       WHERE id = ?`,
    )
    .run(draft.startDate, draft.amount, draft.units, draft.buyPrice, draft.maturityDate, draft.annualRatePct, id);
}

function assertTrancheStillCoversRedemptions(
  trancheId: string,
  draft: TrancheDraft,
  allocations: { trancheId: string; units: number }[],
) {
  const sold = allocations.filter((item) => item.trancheId === trancheId).reduce((sum, item) => sum + item.units, 0);
  const available = draft.units ?? draft.amount;
  if (sold - available > 0.02) {
    throw new InputError("That amount is smaller than what has already been redeemed from the first tranche.");
  }
}

function investmentInputLabel(input: { name: string; ticker: string | null }) {
  return input.ticker ? `${input.ticker} · ${input.name}` : input.name;
}

function mergeInvestmentRecord(sourceId: string, targetId: string) {
  invalidateHistoryCache(sourceId);
  invalidateHistoryCache(targetId);
  const db = getDb();
  const navs = db
    .prepare(
      `SELECT id, url, created_at FROM nav_integrations
       WHERE investment_id IN (?, ?) ORDER BY created_at DESC, id DESC`,
    )
    .all(targetId, sourceId);
  db.prepare(`UPDATE tranches SET investment_id = ? WHERE investment_id = ?`).run(targetId, sourceId);
  db.prepare(`UPDATE valuations SET investment_id = ? WHERE investment_id = ?`).run(targetId, sourceId);
  db.prepare(`UPDATE redemptions SET investment_id = ? WHERE investment_id = ?`).run(targetId, sourceId);
  db.prepare(`UPDATE activity SET investment_id = ? WHERE investment_id = ?`).run(targetId, sourceId);
  db.prepare(
    `INSERT OR IGNORE INTO market_prices (
      investment_id, price_date, open, high, low, close, adj_close, volume, updated_at
    )
    SELECT ?, price_date, open, high, low, close, adj_close, volume, updated_at
    FROM market_prices WHERE investment_id = ?`,
  ).run(targetId, sourceId);
  db.prepare(`DELETE FROM market_prices WHERE investment_id = ?`).run(sourceId);
  db.prepare(
    `INSERT OR IGNORE INTO nav_prices (investment_id, price_date, nav, updated_at)
     SELECT ?, price_date, nav, updated_at FROM nav_prices WHERE investment_id = ?`,
  ).run(targetId, sourceId);
  db.prepare(`DELETE FROM nav_prices WHERE investment_id = ?`).run(sourceId);
  db.prepare(
    `INSERT INTO yahoo_sync_state (investment_id, attempted_on)
     SELECT ?, MAX(attempted_on) FROM yahoo_sync_state WHERE investment_id = ?
     HAVING COUNT(*) > 0
     ON CONFLICT(investment_id) DO UPDATE SET attempted_on = MAX(attempted_on, excluded.attempted_on)`,
  ).run(targetId, sourceId);
  db.prepare(`DELETE FROM yahoo_sync_state WHERE investment_id = ?`).run(sourceId);
  db.prepare(
    `INSERT INTO nav_sync_state (investment_id, attempted_on)
     SELECT ?, MAX(attempted_on) FROM nav_sync_state WHERE investment_id = ?
     HAVING COUNT(*) > 0
     ON CONFLICT(investment_id) DO UPDATE SET attempted_on = MAX(attempted_on, excluded.attempted_on)`,
  ).run(targetId, sourceId);
  db.prepare(`DELETE FROM nav_sync_state WHERE investment_id = ?`).run(sourceId);
  db.prepare(
    `UPDATE investments SET ticker = COALESCE(NULLIF(ticker, ''), (SELECT ticker FROM investments WHERE id = ?))
     WHERE id = ?`,
  ).run(sourceId, targetId);
  db.prepare(`UPDATE investment_aliases SET investment_id = ? WHERE investment_id = ?`).run(targetId, sourceId);
  db.prepare(`INSERT OR REPLACE INTO investment_aliases (alias_id, investment_id) VALUES (?, ?)`).run(sourceId, targetId);
  if (navs.length) {
    db.prepare(`DELETE FROM nav_integrations WHERE investment_id IN (?, ?)`).run(targetId, sourceId);
    const latest = navs[0];
    db.prepare(`INSERT INTO nav_integrations (id, investment_id, url, created_at) VALUES (?, ?, ?, ?)`).run(
      text(latest.id),
      targetId,
      text(latest.url),
      text(latest.created_at),
    );
  }
  db.prepare(`DELETE FROM investments WHERE id = ?`).run(sourceId);
}

export function updateInvestment(
  id: string,
  input: {
    portfolioId: string;
    kind: Kind;
    name: string;
    ticker: string | null;
    exitRatePct: number;
    lockinDays: number;
    tranche: TrancheDraft;
  },
) {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === id);
  if (!investment) throw new InputError("That investment was not found.");
  const portfolio = state.portfolios.find((item) => item.id === input.portfolioId);
  if (!portfolio) throw new InputError("That portfolio was not found.");
  if (investment.kind !== input.kind) throw new InputError("The investment type stays as it was created.");
  const tranches = state.tranches
    .filter((item) => item.investmentId === id)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.createdAt.localeCompare(b.createdAt));
  const first = tranches[0];
  if (!first) throw new InputError("That investment has no tranche to edit.");
  assertTrancheStillCoversRedemptions(first.id, input.tranche, state.allocations);
  const cleanedName = input.name.trim();
  if (!cleanedName) throw new InputError("Investment name cannot be empty.");
  const matching = getDb()
    .prepare(`SELECT id FROM investments WHERE kind = ? AND lower(trim(name)) = lower(trim(?)) AND id != ?`)
    .get(input.kind, cleanedName, id);
  const targetId = matching ? text(matching.id) : id;
  const label = investmentInputLabel({ ...input, name: cleanedName });
  transaction(() => {
    if (targetId !== id) mergeInvestmentRecord(id, targetId);
    getDb()
      .prepare(
        `UPDATE investments
         SET portfolio_id = ?, name = ?, ticker = ?, exit_rate_pct = ?, lockin_days = ?
         WHERE id = ?`,
      )
      .run(input.portfolioId, cleanedName, input.ticker, input.exitRatePct, input.lockinDays, targetId);
    replaceTranche(first.id, input.tranche);
    log({
      type: "investment.updated",
      occurredOn: todayISO(),
      portfolioId: input.portfolioId,
      investmentId: targetId,
      summary: `Updated ${kindName(input.kind)} ${label} in ${portfolio.name}.`,
    });
  });
  invalidateHistoryCache(targetId, first.startDate < input.tranche.startDate ? first.startDate : input.tranche.startDate);
  if (targetId !== id) invalidateHistoryCache(id);
  return targetId;
}

export function moveInvestment(investmentId: string, portfolioId: string) {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === investmentId);
  if (!investment) throw new InputError("That investment was not found.");
  const portfolio = state.portfolios.find((item) => item.id === portfolioId);
  if (!portfolio) throw new InputError("That portfolio was not found.");
  if (investment.portfolioId === portfolioId) return;
  transaction(() => {
    getDb().prepare(`UPDATE investments SET portfolio_id = ? WHERE id = ?`).run(portfolioId, investmentId);
    log({
      type: "investment.moved",
      occurredOn: todayISO(),
      portfolioId,
      investmentId,
      summary: `Set ${investment.ticker ? `${investment.ticker} · ${investment.name}` : investment.name}'s default portfolio for future holdings to ${portfolio.name}.`,
    });
  });
}

export function cloneInvestment(
  sourceId: string,
  input: {
    portfolioId: string;
    kind: Kind;
    name: string;
    ticker: string | null;
    exitRatePct: number;
    lockinDays: number;
    tranche: TrancheDraft;
  },
) {
  const state = loadState();
  const source = state.investments.find((item) => item.id === sourceId);
  if (!source) throw new InputError("That investment was not found.");
  const portfolio = state.portfolios.find((item) => item.id === input.portfolioId);
  if (!portfolio) throw new InputError("That portfolio was not found.");
  const cleanedName = input.name.trim();
  if (!cleanedName) throw new InputError("Investment name cannot be empty.");
  const tranches = state.tranches
    .filter((item) => item.investmentId === sourceId)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.createdAt.localeCompare(b.createdAt));
  const sameKind = source.kind === input.kind;
  const existing = getDb()
    .prepare(`SELECT id FROM investments WHERE kind = ? AND lower(trim(name)) = lower(trim(?))`)
    .get(input.kind, cleanedName);
  const extras = sameKind && !existing ? tranches.slice(1) : [];
  const investmentId = existing ? text(existing.id) : crypto.randomUUID();
  const now = new Date().toISOString();
  transaction(() => {
    if (!existing) {
      getDb()
        .prepare(
          `INSERT INTO investments (
            id, portfolio_id, kind, name, ticker, exit_rate_pct, lockin_days, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(investmentId, input.portfolioId, input.kind, cleanedName, input.ticker, input.exitRatePct, input.lockinDays, now);
    }
    const firstId = crypto.randomUUID();
    writeTranche(firstId, investmentId, input.portfolioId, input.tranche, now);
    for (const tranche of extras) {
      writeTranche(
        crypto.randomUUID(),
        investmentId,
        input.portfolioId,
        {
          startDate: tranche.startDate,
          amount: tranche.amount,
          units: tranche.units,
          buyPrice: tranche.buyPrice,
          maturityDate: tranche.maturityDate,
          annualRatePct: tranche.annualRatePct,
        },
        now,
      );
    }
    if (!existing && sameKind && input.kind !== "fd") {
      for (const valuation of state.valuations.filter((item) => item.investmentId === sourceId)) {
        getDb()
          .prepare(`INSERT INTO valuations (id, investment_id, price, as_of, source, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
          .run(crypto.randomUUID(), investmentId, valuation.price, valuation.asOf, valuation.source, now);
      }
    }
    const label = investmentInputLabel({ ...input, name: cleanedName });
    log({
      type: existing ? "tranche.added" : "investment.cloned",
      occurredOn: todayISO(),
      portfolioId: input.portfolioId,
      investmentId,
      summary: existing
        ? `Added another ${kindName(input.kind)} holding for ${label} in ${portfolio.name}.`
        : `Cloned ${kindName(source.kind)} ${source.name} as ${label} in ${portfolio.name}.`,
    });
  });
  invalidateHistoryCache(investmentId, input.tranche.startDate);
  return investmentId;
}

export function addTranche(investmentId: string, draft: TrancheDraft, portfolioId?: string): string {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === investmentId);
  if (!investment) throw new InputError("That investment was not found.");
  const targetPortfolioId = portfolioId || investment.portfolioId;
  const portfolio = state.portfolios.find((item) => item.id === targetPortfolioId);
  if (!portfolio) throw new InputError("That portfolio was not found.");
  const label = investment.ticker ? `${investment.ticker} · ${investment.name}` : investment.name;
  let trancheId = "";
  transaction(() => {
    trancheId = insertTranche(investmentId, targetPortfolioId, draft);
    log({
      type: "tranche.added",
      occurredOn: draft.startDate,
      portfolioId: targetPortfolioId,
      investmentId,
      trancheId,
      amountIn: draft.amount,
      summary: trancheSummary(label, investment.kind, draft, portfolio?.name),
    });
  });
  invalidateHistoryCache(investmentId, draft.startDate);
  return trancheId;
}

export function updateTranche(trancheId: string, investmentId: string, draft: TrancheDraft) {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === investmentId);
  if (!investment) throw new InputError("That investment was not found.");
  const tranche = state.tranches.find((item) => item.id === trancheId && item.investmentId === investmentId);
  if (!tranche) throw new InputError("That tranche was not found.");
  assertTrancheStillCoversRedemptions(trancheId, draft, state.allocations);
  const label = investment.ticker ? `${investment.ticker} · ${investment.name}` : investment.name;
  transaction(() => {
    replaceTranche(trancheId, draft);
    log({
      type: "tranche.updated",
      occurredOn: todayISO(),
      portfolioId: tranche.portfolioId,
      investmentId,
      trancheId,
      amountIn: draft.amount,
      summary: `Updated ${kindName(investment.kind)} tranche for ${label} on ${draft.startDate}.`,
    });
  });
  invalidateHistoryCache(investmentId, tranche.startDate < draft.startDate ? tranche.startDate : draft.startDate);
}

export function cloneTranche(sourceId: string, investmentId: string, draft: TrancheDraft): string {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === investmentId);
  if (!investment) throw new InputError("That investment was not found.");
  const source = state.tranches.find((item) => item.id === sourceId && item.investmentId === investmentId);
  if (!source) throw new InputError("That tranche was not found.");
  const label = investment.ticker ? `${investment.ticker} · ${investment.name}` : investment.name;
  let clonedId = "";
  transaction(() => {
    clonedId = crypto.randomUUID();
    writeTranche(clonedId, investmentId, source.portfolioId, draft, new Date().toISOString());
    log({
      type: "tranche.cloned",
      occurredOn: draft.startDate,
      portfolioId: source.portfolioId,
      investmentId,
      trancheId: clonedId,
      amountIn: draft.amount,
      summary: `Cloned ${kindName(investment.kind)} tranche for ${label} on ${source.startDate} to ${draft.startDate}.`,
    });
  });
  invalidateHistoryCache(investmentId, draft.startDate);
  return clonedId;
}

export function addValuation(investmentId: string, price: number, asOf: string) {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === investmentId);
  if (!investment) throw new InputError("That investment was not found.");
  if (investment.kind === "fd") throw new InputError("Fixed deposits accrue interest. They do not take a NAV.");
  const label = investment.ticker ? `${investment.ticker} · ${investment.name}` : investment.name;
  transaction(() => {
    getDb()
      .prepare(`INSERT INTO valuations (id, investment_id, price, as_of, source, created_at) VALUES (?, ?, ?, ?, 'manual', ?)`)
      .run(crypto.randomUUID(), investmentId, price, asOf, new Date().toISOString());
    log({
      type: "valuation.updated",
      occurredOn: asOf,
      portfolioId: investment.portfolioId,
      investmentId,
      summary: `Set the price of ${label} to ₹${price.toLocaleString("en-IN", { maximumFractionDigits: 4 })} as of ${asOf}.`,
    });
  });
  invalidateHistoryCache(investmentId, asOf);
}

export function redeemSecurity(investmentId: string, input: { date: string; nav: number; units: number }) {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === investmentId);
  if (!investment) throw new InputError("That investment was not found.");
  if (investment.kind === "fd") throw new InputError("Use an amount to redeem a fixed deposit.");
  const lots = state.tranches
    .filter((tranche) => tranche.investmentId === investmentId)
    .map((tranche) => {
      const sold = state.allocations
        .filter((allocation) => allocation.trancheId === tranche.id && allocation.redeemedOn <= input.date)
        .reduce((sum, allocation) => sum + allocation.units, 0);
      return {
        id: tranche.id,
        startDate: tranche.startDate,
        unitsRemaining: (tranche.units ?? 0) - sold,
        lockEnd: addDays(tranche.startDate, investment.lockinDays),
      };
    });
  const allocated = allocateSecurityRedemption({
    lots,
    units: input.units,
    nav: input.nav,
    date: input.date,
    exitRatePct: investment.exitRatePct,
  });
  if (!allocated.ok) throw new InputError(allocated.error);
  const label = investment.ticker ? `${investment.ticker} · ${investment.name}` : investment.name;
  transaction(() => {
    writeRedemption(investment, input.date, input.nav, allocated);
    getDb()
      .prepare(`INSERT INTO valuations (id, investment_id, price, as_of, created_at) VALUES (?, ?, ?, ?, ?)`)
      .run(crypto.randomUUID(), investmentId, input.nav, input.date, new Date().toISOString());
    logRedemptionByPortfolio(investment, input.date, allocated, (part) =>
      `Redeemed ${part.units.toLocaleString("en-IN", { maximumFractionDigits: 6 })} units of ${label} on ${input.date} at ₹${input.nav.toLocaleString("en-IN", { maximumFractionDigits: 4 })}. Gross ₹${part.gross.toLocaleString("en-IN")}, exit load ₹${part.exitLoad.toLocaleString("en-IN")}, net ₹${part.net.toLocaleString("en-IN")}.`,
    );
  });
  invalidateHistoryCache(investmentId, input.date);
}

export function redeemFd(investmentId: string, input: { date: string; cash: number | "all" }) {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === investmentId);
  if (!investment || investment.kind !== "fd") throw new InputError("That fixed deposit was not found.");
  const lots = state.tranches
    .filter((tranche) => tranche.investmentId === investmentId)
    .map((tranche) => {
      const withdrawn = state.allocations
        .filter((allocation) => allocation.trancheId === tranche.id && allocation.redeemedOn <= input.date)
        .reduce((sum, allocation) => sum + allocation.units, 0);
      return {
        id: tranche.id,
        startDate: tranche.startDate,
        principalRemaining: tranche.amount - withdrawn,
        annualRatePct: tranche.annualRatePct ?? 0,
        maturityDate: tranche.maturityDate ?? tranche.startDate,
      };
    });
  const active = lots.filter((lot) => input.date >= lot.startDate && lot.principalRemaining > 0);
  const total = active.reduce((sum, lot) => sum + fdValueAt(lot, input.date), 0);
  const cash = input.cash === "all" ? total : input.cash;
  const allocated = allocateFdRedemption({ lots, cash, date: input.date });
  if (!allocated.ok) throw new InputError(allocated.error);
  transaction(() => {
    writeRedemption(investment, input.date, null, allocated);
    logRedemptionByPortfolio(investment, input.date, allocated, (part) =>
      `Withdrew ₹${part.net.toLocaleString("en-IN")} from the fixed deposit at ${investment.name} on ${input.date}. Principal reduced by ₹${part.units.toLocaleString("en-IN")}.`,
    );
  });
  invalidateHistoryCache(investmentId, input.date);
}

function logRedemptionByPortfolio(
  investment: InvestmentRow,
  date: string,
  allocated: Extract<ReturnType<typeof allocateSecurityRedemption>, { ok: true }>,
  summary: (part: { units: number; gross: number; exitLoad: number; net: number }) => string,
) {
  const portfolioByTranche = new Map(loadState().tranches.map((tranche) => [tranche.id, tranche.portfolioId]));
  const groups = new Map<string, { units: number; gross: number; exitLoad: number; net: number }>();
  for (const allocation of allocated.allocations) {
    const portfolioId = portfolioByTranche.get(allocation.trancheId);
    if (!portfolioId) continue;
    const part = groups.get(portfolioId) ?? { units: 0, gross: 0, exitLoad: 0, net: 0 };
    part.units += allocation.units;
    part.gross += allocation.gross;
    part.exitLoad += allocation.exitLoad;
    part.net += allocation.net;
    groups.set(portfolioId, part);
  }
  for (const [portfolioId, part] of groups) {
    log({
      type: "redemption.recorded",
      occurredOn: date,
      portfolioId,
      investmentId: investment.id,
      amountOut: part.net,
      summary: summary(part),
    });
  }
}

function writeRedemption(
  investment: InvestmentRow,
  date: string,
  nav: number | null,
  allocated: Extract<ReturnType<typeof allocateSecurityRedemption>, { ok: true }>,
) {
  const redemptionId = crypto.randomUUID();
  const db = getDb();
  db.prepare(
    `INSERT INTO redemptions (
      id, investment_id, redeemed_on, nav, units, gross_amount, exit_load, net_amount, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    redemptionId,
    investment.id,
    date,
    nav,
    allocated.units,
    allocated.gross,
    allocated.exitLoad,
    allocated.net,
    new Date().toISOString(),
  );
  const insertAllocation = db.prepare(
    `INSERT INTO redemption_allocations (
      id, redemption_id, tranche_id, units, gross_amount, exit_load, net_amount
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const allocation of allocated.allocations) {
    insertAllocation.run(
      crypto.randomUUID(),
      redemptionId,
      allocation.trancheId,
      allocation.units,
      allocation.gross,
      allocation.exitLoad,
      allocation.net,
    );
  }
}

export function syncMaturities(today = todayISO()) {
  const state = loadState();
  const logged = new Set(
    state.activity.filter((item) => item.type === "fd.matured").map((item) => item.trancheId),
  );
  for (const tranche of state.tranches) {
    if (!tranche.maturityDate || tranche.maturityDate > today || logged.has(tranche.id)) continue;
    const investment = state.investments.find((item) => item.id === tranche.investmentId);
    if (!investment || investment.kind !== "fd") continue;
    const withdrawn = state.allocations
      .filter((allocation) => allocation.trancheId === tranche.id)
      .reduce((sum, allocation) => sum + allocation.units, 0);
    const remaining = tranche.amount - withdrawn;
    if (remaining <= 0.009) continue;
    const portfolio = state.portfolios.find((item) => item.id === tranche.portfolioId);
    const value = accruedFd(
      remaining,
      tranche.annualRatePct ?? 0,
      tranche.startDate,
      tranche.maturityDate,
      tranche.maturityDate,
    );
    getDb()
      .prepare(
        `INSERT OR IGNORE INTO activity (
          id, type, occurred_on, portfolio_id, investment_id, tranche_id,
          amount_in, amount_out, summary, created_at
        ) VALUES (?, 'fd.matured', ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      )
      .run(
        crypto.randomUUID(),
        tranche.maturityDate,
        tranche.portfolioId,
        investment.id,
        tranche.id,
        `Fixed deposit at ${investment.name}${portfolio ? ` in ${portfolio.name}` : ""} matured on ${tranche.maturityDate}. Accrued value ₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })} stays invested until you record the payout.`,
        new Date().toISOString(),
      );
  }
}

function rebalanceRedemption(redemptionId: string) {
  const rows = getDb()
    .prepare(
      `SELECT units, gross_amount, exit_load, net_amount FROM redemption_allocations WHERE redemption_id = ?`,
    )
    .all(redemptionId);
  if (!rows.length) {
    getDb().prepare(`DELETE FROM redemptions WHERE id = ?`).run(redemptionId);
    return;
  }
  const units = rows.reduce((sum, row) => sum + num(row.units), 0);
  const gross = rows.reduce((sum, row) => sum + num(row.gross_amount), 0);
  const exitLoad = rows.reduce((sum, row) => sum + num(row.exit_load), 0);
  const net = rows.reduce((sum, row) => sum + num(row.net_amount), 0);
  getDb()
    .prepare(`UPDATE redemptions SET units = ?, gross_amount = ?, exit_load = ?, net_amount = ? WHERE id = ?`)
    .run(units, gross, exitLoad, net, redemptionId);
}

function removeInvestmentRows(investmentId: string) {
  const db = getDb();
  db.prepare(
    `DELETE FROM redemption_allocations WHERE redemption_id IN (SELECT id FROM redemptions WHERE investment_id = ?)
      OR tranche_id IN (SELECT id FROM tranches WHERE investment_id = ?)`,
  ).run(investmentId, investmentId);
  db.prepare(`DELETE FROM redemptions WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM valuations WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM market_prices WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM yahoo_sync_state WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM nav_prices WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM nav_sync_state WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM investment_history_cache WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM nav_integrations WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM investment_aliases WHERE investment_id = ? OR alias_id = ?`).run(investmentId, investmentId);
  db.prepare(`DELETE FROM activity WHERE investment_id = ? OR tranche_id IN (SELECT id FROM tranches WHERE investment_id = ?)`)
    .run(investmentId, investmentId);
  db.prepare(`DELETE FROM tranches WHERE investment_id = ?`).run(investmentId);
  db.prepare(`DELETE FROM investments WHERE id = ?`).run(investmentId);
}

function removeTrancheRows(trancheId: string) {
  const db = getDb();
  const redemptionIds = db
    .prepare(`SELECT redemption_id FROM redemption_allocations WHERE tranche_id = ?`)
    .all(trancheId)
    .map((row) => text(row.redemption_id));
  db.prepare(`DELETE FROM redemption_allocations WHERE tranche_id = ?`).run(trancheId);
  for (const redemptionId of redemptionIds) rebalanceRedemption(redemptionId);
  db.prepare(`DELETE FROM activity WHERE tranche_id = ?`).run(trancheId);
  db.prepare(`DELETE FROM tranches WHERE id = ?`).run(trancheId);
}

export function deletePortfolio(id: string) {
  const state = loadState();
  const portfolio = state.portfolios.find((item) => item.id === id);
  if (!portfolio) throw new InputError("That portfolio was not found.");
  const trancheIds = state.tranches.filter((item) => item.portfolioId === id).map((item) => item.id);
  const investmentIds = new Set([
    ...state.tranches.filter((item) => item.portfolioId === id).map((item) => item.investmentId),
    ...state.investments.filter((item) => item.portfolioId === id).map((item) => item.id),
  ]);
  transaction(() => {
    for (const trancheId of trancheIds) removeTrancheRows(trancheId);
    getDb().prepare(`DELETE FROM activity WHERE portfolio_id = ?`).run(id);
    for (const investmentId of investmentIds) {
      const remaining = getDb()
        .prepare(`SELECT portfolio_id FROM tranches WHERE investment_id = ? ORDER BY start_date, created_at LIMIT 1`)
        .get(investmentId);
      if (!remaining) removeInvestmentRows(investmentId);
      else if (state.investments.find((investment) => investment.id === investmentId)?.portfolioId === id) {
        getDb().prepare(`UPDATE investments SET portfolio_id = ? WHERE id = ?`).run(text(remaining.portfolio_id), investmentId);
      }
    }
    getDb().prepare(`DELETE FROM portfolios WHERE id = ?`).run(id);
    log({
      type: "portfolio.deleted",
      occurredOn: todayISO(),
      portfolioId: id,
      summary: `Deleted portfolio ${portfolio.name} and ${trancheIds.length} holding${trancheIds.length === 1 ? "" : "s"} inside it.`,
    });
  });
  invalidateHistoryCache(undefined, state.tranches
    .filter((item) => item.portfolioId === id)
    .reduce<string | null>((date, item) => !date || item.startDate < date ? item.startDate : date, null) ?? undefined);
}

export function deleteInvestment(id: string) {
  const state = loadState();
  const investment = state.investments.find((item) => item.id === resolveInvestmentId(id));
  if (!investment) throw new InputError("That investment was not found.");
  const earliest = state.tranches
    .filter((tranche) => tranche.investmentId === investment.id)
    .reduce<string | null>((date, tranche) => !date || tranche.startDate < date ? tranche.startDate : date, null);
  transaction(() => {
    removeInvestmentRows(investment.id);
  });
  invalidateHistoryCache(undefined, earliest ?? undefined);
  return investment.portfolioId;
}

export function deleteTranche(id: string) {
  const state = loadState();
  const tranche = state.tranches.find((item) => item.id === id);
  if (!tranche) throw new InputError("That tranche was not found.");
  const investment = state.investments.find((item) => item.id === tranche.investmentId);
  if (!investment) throw new InputError("That investment was not found.");
  const portfolio = state.portfolios.find((item) => item.id === tranche.portfolioId);
  const label = investment.ticker && investment.ticker !== investment.name ? `${investment.ticker} · ${investment.name}` : investment.name;
  const siblings = state.tranches.filter((item) => item.investmentId === investment.id);
  const money = tranche.amount.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
  let destination = `/investments/${investment.id}`;
  transaction(() => {
    removeTrancheRows(id);
    log({
      type: "tranche.deleted",
      occurredOn: todayISO(),
      portfolioId: tranche.portfolioId,
      investmentId: investment.id,
      trancheId: id,
      summary: `Deleted the ${tranche.startDate} tranche of ${money} from ${label}${portfolio ? ` in ${portfolio.name}` : ""}.`,
    });
    if (siblings.length === 1) {
      removeInvestmentRows(investment.id);
      destination = `/portfolios/${tranche.portfolioId}`;
    }
  });
  invalidateHistoryCache(investment.id, tranche.startDate);
  return destination;
}

function kindName(kind: Kind): string {
  if (kind === "mf") return "mutual fund";
  if (kind === "etf") return "ETF";
  if (kind === "fd") return "fixed deposit";
  return "stock";
}

function trancheSummary(label: string, kind: Kind, draft: TrancheDraft, portfolioName?: string): string {
  const where = portfolioName ? ` in ${portfolioName}` : "";
  const money = draft.amount.toLocaleString("en-IN", { style: "currency", currency: "INR" });
  if (kind === "fd") {
    return `Added a ${money} deposit to ${label}${where} on ${draft.startDate}, maturing ${draft.maturityDate} at ${draft.annualRatePct}% a year.`;
  }
  return `Added a ${money} tranche to ${label}${where} on ${draft.startDate}: ${draft.units?.toLocaleString("en-IN", { maximumFractionDigits: 6 })} units at ₹${draft.buyPrice?.toLocaleString("en-IN", { maximumFractionDigits: 4 })}.`;
}
