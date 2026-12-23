import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { DatabaseSync } from "node:sqlite";

const testPath = path.join(process.cwd(), "data", `portfolio-regression-${crypto.randomUUID()}.sqlite`);
process.env.PORTFOLIO_DB = testPath;

let migratedDb: DatabaseSync | undefined;

after(() => {
  migratedDb?.close();
  for (const suffix of ["", "-shm", "-wal"]) {
    try {
      fs.unlinkSync(`${testPath}${suffix}`);
    } catch {
      // The file may not have been created if setup failed.
    }
  }
});

test("deduplicates identities while preserving history and globally deleting all related data", async () => {
  const legacyDb = new DatabaseSync(testPath);
  legacyDb.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE portfolios (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE investments (
      id TEXT PRIMARY KEY, portfolio_id TEXT NOT NULL REFERENCES portfolios(id), kind TEXT NOT NULL,
      name TEXT NOT NULL, ticker TEXT, exit_rate_pct REAL NOT NULL DEFAULT 0,
      lockin_days INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
    );
    CREATE TABLE tranches (
      id TEXT PRIMARY KEY, investment_id TEXT NOT NULL REFERENCES investments(id), start_date TEXT NOT NULL,
      amount REAL NOT NULL, units REAL, buy_price REAL, maturity_date TEXT, annual_rate_pct REAL, created_at TEXT NOT NULL
    );
    CREATE TABLE valuations (
      id TEXT PRIMARY KEY, investment_id TEXT NOT NULL REFERENCES investments(id), price REAL NOT NULL,
      as_of TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE redemptions (
      id TEXT PRIMARY KEY, investment_id TEXT NOT NULL REFERENCES investments(id), redeemed_on TEXT NOT NULL,
      nav REAL, units REAL, gross_amount REAL NOT NULL, exit_load REAL NOT NULL, net_amount REAL NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE redemption_allocations (
      id TEXT PRIMARY KEY, redemption_id TEXT NOT NULL REFERENCES redemptions(id),
      tranche_id TEXT NOT NULL REFERENCES tranches(id), units REAL NOT NULL, gross_amount REAL NOT NULL,
      exit_load REAL NOT NULL, net_amount REAL NOT NULL
    );
    CREATE TABLE nav_integrations (
      id TEXT PRIMARY KEY, investment_id TEXT NOT NULL UNIQUE REFERENCES investments(id),
      url TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE activity (
      id TEXT PRIMARY KEY, type TEXT NOT NULL, occurred_on TEXT NOT NULL, portfolio_id TEXT,
      investment_id TEXT, tranche_id TEXT, amount_in REAL, amount_out REAL, summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    INSERT INTO portfolios VALUES ('p1', 'Portfolio one', '2020-01-01');
    INSERT INTO portfolios VALUES ('p2', 'Portfolio two', '2020-01-02');
    INSERT INTO investments VALUES ('i1', 'p1', 'mf', '  Acme Fund ', NULL, 1, 0, '2020-01-01');
    INSERT INTO investments VALUES ('i2', 'p2', 'mf', 'acme fund', NULL, 1, 0, '2020-01-02');
    INSERT INTO investments VALUES ('i3', 'p2', 'stock', 'ACME FUND', 'ACME', 0, 0, '2020-01-03');
    INSERT INTO investments VALUES ('i4', 'p1', 'mf', 'ACME FUND', NULL, 1, 0, '2020-01-04');
    INSERT INTO tranches VALUES ('t1', 'i1', '2020-01-01', 100, 10, 10, NULL, NULL, '2020-01-01');
    INSERT INTO tranches VALUES ('t2', 'i2', '2020-02-01', 200, 20, 10, NULL, NULL, '2020-02-01');
    INSERT INTO tranches VALUES ('t3', 'i4', '2020-03-01', 300, 30, 10, NULL, NULL, '2020-03-01');
    INSERT INTO valuations VALUES ('v1', 'i1', 11, '2021-01-01', '2021-01-01');
    INSERT INTO valuations VALUES ('v2', 'i2', 12, '2021-01-02', '2021-01-02');
    INSERT INTO redemptions VALUES ('r1', 'i2', '2021-02-01', 12, 2, 24, 0, 24, '2021-02-01');
    INSERT INTO redemption_allocations VALUES ('a1', 'r1', 't2', 2, 24, 0, 24);
    INSERT INTO nav_integrations VALUES ('n1', 'i1', 'https://old.example/nav', '2021-01-01');
    INSERT INTO nav_integrations VALUES ('n2', 'i2', 'https://new.example/nav', '2021-02-01');
    INSERT INTO activity VALUES ('h1', 'redemption.recorded', '2021-02-01', 'p2', 'i2', NULL, NULL, 24, 'Redeemed in portfolio two', '2021-02-01');
    INSERT INTO activity VALUES ('h2', 'tranche.added', '2020-03-01', 'p1', 'i4', 't3', 300, NULL, 'Added in portfolio one', '2020-03-01');
  `);
  legacyDb.close();

  const database = await import("./db");
  migratedDb = database.getDb();
  const initial = database.loadState();
  assert.equal(initial.investments.filter((item) => item.kind === "mf").length, 1);
  assert.equal(initial.investments.find((item) => item.id === "i1")?.marked, false);
  assert.equal(initial.investments.find((item) => item.kind === "stock")?.id, "i3");
  assert.equal(database.resolveInvestmentId("i2"), "i1");
  assert.equal(database.resolveInvestmentId("i4"), "i1");
  assert.deepEqual(
    initial.tranches.filter((item) => item.investmentId === "i1").map((item) => item.portfolioId).sort(),
    ["p1", "p1", "p2"],
  );
  assert.equal(initial.valuations.filter((item) => item.investmentId === "i1").length, 2);
  assert.equal(initial.allocations.length, 1);
  assert.equal(initial.activity.find((item) => item.id === "h1")?.investmentId, "i1");
  assert.equal(initial.navIntegrations.length, 1);
  assert.equal(initial.navIntegrations[0].url, "https://new.example/nav");

  const sharedId = database.createInvestment({
    portfolioId: "p2",
    kind: "mf",
    name: "  aCmE fUnD  ",
    ticker: null,
    exitRatePct: 1,
    lockinDays: 0,
    tranche: {
      startDate: "2022-01-01",
      amount: 50,
      units: 5,
      buyPrice: 10,
      maturityDate: null,
      annualRatePct: null,
    },
  });
  assert.equal(sharedId, "i1");
  assert.equal(database.loadState().investments.filter((item) => item.kind === "mf").length, 1);
  assert.equal(database.loadState().tranches.filter((item) => item.portfolioId === "p2").length, 2);
  database.addValuation(sharedId, 15.25, "2022-01-03");
  const manualValuation = database.loadState().valuations.find((item) => item.asOf === "2022-01-03");
  assert.equal(manualValuation?.price, 15.25);
  assert.equal(manualValuation?.source, "manual");
  database.saveNavIntegration(sharedId, "https://api.mfapi.in/mf/140225/latest");
  assert.equal(database.loadState().navIntegrations[0].url, "https://api.mfapi.in/mf/140225");
  const originalFetch = globalThis.fetch;
  let latestPayload = { data: [{ date: "03-01-2022", nav: "99" }] };
  globalThis.fetch = async () =>
    new Response(JSON.stringify(latestPayload), { status: 200, headers: { "content-type": "application/json" } });
  try {
    await database.syncLatestNavIntegrations(true);
    assert.equal(
      database.loadState().valuations.find((item) => item.asOf === "2022-01-03")?.price,
      15.25,
      "same-day manual NAVs take precedence over integration data",
    );
    latestPayload = { data: [{ date: "04-01-2022", nav: "16.25" }] };
    await database.syncLatestNavIntegrations(true);
  } finally {
    globalThis.fetch = originalFetch;
  }
  const integratedValuation = database.loadState().valuations.find((item) => item.asOf === "2022-01-04");
  assert.equal(integratedValuation?.price, 16.25);
  assert.equal(integratedValuation?.source, "integration");
  assert.equal(remainingCount("nav_prices"), 2);
  assert.deepEqual(database.getStoredNavPriceHistory(sharedId), [
    { date: "2022-01-03", nav: 99 },
    { date: "2022-01-04", nav: 16.25 },
  ]);
  const history = await import("./history");
  assert.deepEqual(history.getInvestmentHistory(sharedId, "2022-01-04"), [
    { date: "2022-01-03", nav: 15.25, marketValue: 960.75, investedValue: 630, profitLoss: 330.75 },
    { date: "2022-01-04", nav: 16.25, marketValue: 1023.75, investedValue: 630, profitLoss: 393.75 },
  ]);
  assert.equal(remainingCount("investment_history_cache"), 2, "calculated daily values should be persisted");
  assert.equal(
    history.getInvestmentHistory(sharedId, "2022-01-04")[1].marketValue,
    1023.75,
    "subsequent chart reads should use the persisted calculated value",
  );
  assert.equal(
    history.getPortfolioHistory("2022-01-04").find((point) => point.date === "2022-01-03")?.marketValue,
    960.75,
  );
  assert.ok(remainingCount("portfolio_history_cache") > 0, "consolidated chart values should be persisted");
  const fdId = database.createInvestment({
    portfolioId: "p1",
    kind: "fd",
    name: "Test deposit",
    ticker: null,
    exitRatePct: 0,
    lockinDays: 0,
    tranche: {
      startDate: "2022-01-01",
      amount: 1000,
      units: null,
      buyPrice: null,
      maturityDate: "2022-03-01",
      annualRatePct: 8,
    },
  });
  const fdHistory = history.getInvestmentHistory(fdId, "2022-01-05");
  assert.equal(fdHistory.length, 5);
  assert.equal(fdHistory[0].marketValue, 1000);
  assert.equal(fdHistory[0].nav, null);
  assert.ok(fdHistory[4].marketValue > fdHistory[0].marketValue);
  database.deleteInvestment(fdId);
  assert.equal(database.toggleInvestmentMark(sharedId), true);
  assert.equal(database.loadState().investments.find((item) => item.id === sharedId)?.marked, true);

  database.deleteInvestment(sharedId);
  const remaining = database.getDb();
  assert.equal(remaining.prepare(`SELECT COUNT(*) AS count FROM investments`).get()?.count, 1);
  for (const table of ["tranches", "valuations", "redemptions", "redemption_allocations", "nav_integrations", "nav_prices", "nav_sync_state", "investment_history_cache", "portfolio_history_cache", "investment_aliases", "activity"]) {
    assert.equal(remaining.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()?.count, 0, `${table} should be removed`);
  }
  assert.equal(database.loadState().investments.some((item) => item.id === "i3"), true);

  database.saveYahooTicker("i3", "AAPL");
  const quote = {
    date: "2022-01-05",
    open: 100,
    high: 105,
    low: 99,
    close: 103,
    adjClose: 101,
    volume: 1000,
  };
  database.upsertYahooPrices("i3", [quote, quote]);
  assert.equal(remainingCount("market_prices"), 1);
  assert.equal(database.getLatestYahooPrice("i3").price?.close, 103);
  database.upsertYahooPrices("i3", [{ ...quote, close: 104 }]);
  assert.equal(remainingCount("market_prices"), 1, "same instrument/date updates rather than duplicates");
  assert.equal(database.getLatestYahooPrice("i3").price?.close, 104);
  assert.equal(
    database.loadState().valuations.find((item) => item.investmentId === "i3" && item.asOf === quote.date)?.source,
    "yahoo",
  );
  database.getDb()
    .prepare(`INSERT INTO yahoo_sync_state (investment_id, attempted_on) VALUES (?, ?)`)
    .run("i3", "2022-01-05");
  database.deleteInvestment("i3");
  assert.equal(remainingCount("market_prices"), 0);
  assert.equal(remainingCount("yahoo_sync_state"), 0);

  function remainingCount(table: string) {
    return Number(database.getDb().prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()?.count ?? 0);
  }
});
