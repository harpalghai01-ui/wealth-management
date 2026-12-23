"use client";

import { useActionState, useState } from "react";
import { saveYahooTickerAction, type ActionResult } from "@/app/actions";
import { kindLabel } from "@/lib/format";

type YahooInvestment = {
  id: string;
  name: string;
  ticker: string | null;
  kind: "stock" | "etf";
  price: number | null;
  priceDate: string | null;
};

function YahooTickerRow({ investment }: { investment: YahooInvestment }) {
  const [state, action, pending] = useActionState(saveYahooTickerAction, { error: "" } satisfies ActionResult);
  const [ticker, setTicker] = useState(investment.ticker ?? "");
  const [testResult, setTestResult] = useState<{ close: number; date: string } | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const formId = `yahoo-ticker-${investment.id}`;

  async function testTicker() {
    if (!ticker.trim()) {
      setTestError("Enter a Yahoo Finance ticker first.");
      setTestResult(null);
      return;
    }
    setTesting(true);
    setTestError(null);
    try {
      const response = await fetch("/api/yahoo/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticker }),
      });
      const result = (await response.json()) as {
        error?: string;
        price?: { close?: number; date?: string };
      };
      if (!response.ok || !result.price?.close || !result.price.date) {
        throw new Error(result.error ?? "Yahoo Finance returned no recent daily closing price.");
      }
      setTestResult({ close: result.price.close, date: result.price.date });
    } catch (error) {
      setTestResult(null);
      setTestError(error instanceof Error ? error.message : "Yahoo Finance test failed.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <tr>
      <td className="gw-integration-investment"><strong>{investment.name}</strong></td>
      <td>{kindLabel[investment.kind]}</td>
      <td className="gw-integration-number">
        {testResult
          ? testResult.close.toLocaleString("en-IN", { maximumFractionDigits: 4 })
          : investment.price === null
            ? "—"
            : investment.price.toLocaleString("en-IN", { maximumFractionDigits: 4 })}
      </td>
      <td>{testResult?.date ?? investment.priceDate ?? "—"}</td>
      <td>
        <form id={formId} action={action}>
          <input type="hidden" name="investmentId" value={investment.id} />
        </form>
        <input
          form={formId}
          aria-label={`Yahoo Finance ticker for ${investment.name}`}
          name="ticker"
          type="text"
          autoCapitalize="characters"
          maxLength={32}
          pattern="[A-Za-z0-9.^=_-]+"
          placeholder={investment.kind === "etf" ? "NSE: NIFTYBEES.NS · US: VOO" : "NSE: RELIANCE.NS · BSE: RELIANCE.BO · US: AAPL"}
          value={ticker}
          onChange={(event) => {
            setTicker(event.target.value);
            setTestResult(null);
          }}
          required
        />
      </td>
      <td>
        <div className="gw-integration-actions">
          <button type="button" className="gw-mini" onClick={testTicker} disabled={testing}>
            {testing ? "Testing…" : "Test fetch"}
          </button>
          <button className="gw-button" type="submit" form={formId} disabled={pending}>
            {pending
              ? "Saving…"
              : state.saved && ticker.toUpperCase() === investment.ticker?.toUpperCase()
                ? "Saved"
                : "Save ticker"}
          </button>
        </div>
        {state.error ? <span className="gw-error gw-integration-feedback">{state.error}</span> : null}
        {testError ? <span className="gw-error gw-integration-feedback">{testError}</span> : null}
        {testResult ? (
          <span className="gw-note gw-integration-feedback">
            Test result: {testResult.close.toLocaleString("en-IN", { maximumFractionDigits: 4 })} on {testResult.date}
          </span>
        ) : null}
      </td>
    </tr>
  );
}

export function YahooIntegrationTable({ investments }: { investments: YahooInvestment[] }) {
  return (
    <section className="gw-panel gw-reveal gw-section-gap">
      <div className="gw-panel-title">
        <h2>Stocks and ETFs · Yahoo Finance</h2>
        <span>{investments.length}</span>
      </div>
      <p className="gw-note">
        Enter the Yahoo Finance symbol, including the exchange suffix for Indian listings. Examples: RELIANCE.NS,
        RELIANCE.BO, AAPL, VOO. Daily closing prices are used; adjusted close is stored separately and not used for valuation.
      </p>
      <div className="gw-integration-scroll">
        <table className="gw-integration-table gw-yahoo-table">
          <thead>
            <tr>
              <th scope="col">Investment</th>
              <th scope="col">Type</th>
              <th scope="col">Latest close</th>
              <th scope="col">Price date</th>
              <th scope="col">Yahoo ticker</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {investments.map((investment) => (
              <YahooTickerRow key={investment.id} investment={investment} />
            ))}
            {!investments.length ? (
              <tr>
                <td className="gw-integration-empty" colSpan={6}>No stock or ETF investments yet.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
