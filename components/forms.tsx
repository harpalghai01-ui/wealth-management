"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  addTrancheAction,
  addValuationAction,
  cloneInvestmentAction,
  cloneTrancheAction,
  createInvestmentAction,
  createPortfolioAction,
  moveInvestmentAction,
  redeemAction,
  renamePortfolioAction,
  saveNavIntegrationAction,
  updateInvestmentAction,
  updateTrancheAction,
  type ActionResult,
} from "@/app/actions";
import {
  allocateFdRedemption,
  allocateSecurityRedemption,
  fdLotsOn,
  fdValueAt,
  securityLotsOn,
  unitsFromRedemption,
} from "@/lib/calc";
import { formatDate, formatUnits, inr } from "@/lib/format";
import { parseLatestNav } from "@/lib/nav";
import type { Kind } from "@/lib/types";

const initial: ActionResult = { error: "" };

function SubmitButton({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="gw-button" type="submit" disabled={pending}>
      {pending ? "Saving…" : children}
    </button>
  );
}

function FieldError({ error }: { error: string }) {
  if (!error) return null;
  return <p className="gw-error gw-span-2">{error}</p>;
}

export function CreatePortfolioForm() {
  const [state, action] = useActionState(createPortfolioAction, initial);
  return (
    <section className="gw-panel gw-reveal">
      <div className="gw-panel-title">
        <h2>New portfolio</h2>
      </div>
      <form className="gw-form" action={action}>
        <label className="gw-field gw-span-2">
          Name
          <input name="name" placeholder="Portfolio 1" required maxLength={80} />
        </label>
        <FieldError error={state.error} />
        <div className="gw-form-actions gw-span-2">
          <SubmitButton>Create portfolio</SubmitButton>
        </div>
      </form>
    </section>
  );
}

export function RenamePortfolioForm({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(renamePortfolioAction, initial);
  return (
    <form className="gw-form" action={action}>
      <input type="hidden" name="portfolioId" value={id} />
      <label className="gw-field">
        Portfolio name
        <input name="name" defaultValue={name} required maxLength={80} />
      </label>
      <div className="gw-form-actions" style={{ alignSelf: "end" }}>
        <SubmitButton>Rename</SubmitButton>
      </div>
      <FieldError error={state.error} />
    </form>
  );
}

const kinds: { id: Kind; label: string }[] = [
  { id: "mf", label: "Mutual fund" },
  { id: "stock", label: "Stock" },
  { id: "etf", label: "ETF" },
  { id: "fd", label: "Fixed deposit" },
];

export type InvestmentFormDefaults = {
  portfolioId?: string;
  kind?: Kind;
  name?: string;
  ticker?: string;
  exitRate?: string;
  lockin?: string;
  startDate?: string;
  amount?: string;
  nav?: string;
  units?: string;
  quantity?: string;
  price?: string;
  principal?: string;
  annualRate?: string;
  maturityDate?: string;
};

export function CreateInvestmentForm({
  portfolioId,
  portfolios,
  today,
  defaults,
  mode = "create",
  investmentId,
  sourceId,
  embedded = false,
  title = "Add an investment",
  submitLabel = "Add investment",
  note,
  onSaved,
}: {
  portfolioId: string;
  portfolios?: { id: string; name: string }[];
  today: string;
  defaults?: InvestmentFormDefaults;
  mode?: "create" | "edit" | "clone";
  investmentId?: string;
  sourceId?: string;
  embedded?: boolean;
  title?: string;
  submitLabel?: string;
  note?: string;
  onSaved?: () => void;
}) {
  const serverAction = mode === "edit" ? updateInvestmentAction : mode === "clone" ? cloneInvestmentAction : createInvestmentAction;
  const [state, action] = useActionState(serverAction, initial);
  const [kind, setKind] = useState<Kind>(defaults?.kind ?? "mf");
  useEffect(() => {
    if (state.saved) onSaved?.();
  }, [onSaved, state.saved]);
  const form = (
    <>
      {title ? (
        <div className="gw-panel-title">
          <h2>{title}</h2>
        </div>
      ) : null}
      {note ? <p className="gw-note">{note}</p> : null}
      <form className="gw-form" action={action}>
        {investmentId ? <input type="hidden" name="investmentId" value={investmentId} /> : null}
        {sourceId ? <input type="hidden" name="sourceId" value={sourceId} /> : null}
        {portfolios && portfolios.length > 1 ? (
          <label className="gw-field gw-span-2">
            {mode === "edit" ? "Default portfolio for future holdings" : "Portfolio"}
            <select name="portfolioId" defaultValue={defaults?.portfolioId ?? portfolioId}>
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="portfolioId" value={defaults?.portfolioId ?? portfolioId} />
        )}
        <input type="hidden" name="kind" value={kind} />
        <div className="gw-field gw-span-2">
          Type
          <div className="gw-kind" role="group" aria-label="Investment type">
            {kinds.map((item) => (
              <button key={item.id} type="button" aria-pressed={kind === item.id} disabled={mode === "edit" && item.id !== kind} onClick={() => setKind(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {kind === "stock" || kind === "etf" ? (
          <>
            <label className="gw-field">
              Yahoo Finance ticker
              <input
                name="ticker"
                placeholder="Indian: RELIANCE.NS / RELIANCE.BO · US: AAPL / VOO"
                required
                maxLength={32}
                pattern="[A-Za-z0-9.^=_-]+"
                defaultValue={defaults?.ticker}
              />
            </label>
            <label className="gw-field">
              Full name, optional
              <input name="name" placeholder="Reliance Industries" maxLength={120} defaultValue={defaults?.name} />
            </label>
          </>
        ) : (
          <label className="gw-field gw-span-2">
            {kind === "fd" ? "Bank name" : "Mutual fund name"}
            <input name="name" required maxLength={120} placeholder={kind === "fd" ? "State Bank of India" : "HDFC Flexi Cap"} defaultValue={defaults?.name} />
          </label>
        )}
        <SharedTerms kind={kind} exitRate={defaults?.exitRate} lockin={defaults?.lockin} />
        <PurchaseFields kind={kind} today={today} defaults={defaults} />
        <FieldError error={state.error} />
        <div className="gw-form-actions gw-span-2">
          <SubmitButton>{submitLabel}</SubmitButton>
        </div>
      </form>
    </>
  );
  if (embedded) return form;
  return <section className="gw-panel gw-reveal gw-section-gap">{form}</section>;
}

export function AddTrancheForm({
  investmentId,
  kind,
  today,
  portfolios = [],
  portfolioId = "",
}: {
  investmentId: string;
  kind: Kind;
  today: string;
  portfolios?: { id: string; name: string }[];
  portfolioId?: string;
}) {
  const [state, action] = useActionState(addTrancheAction, initial);
  return (
    <section className="gw-panel gw-reveal">
      <div className="gw-panel-title">
        <h2>Add a tranche</h2>
      </div>
      <p className="gw-note">
        Exit load and lock-in stay with the investment. This tranche keeps its own date, amount, and price.
      </p>
      <form className="gw-form" action={action}>
        <input type="hidden" name="investmentId" value={investmentId} />
        <input type="hidden" name="kind" value={kind} />
        {portfolios.length > 1 ? (
          <label className="gw-field gw-span-2">
            Portfolio for this purchase
            <select name="portfolioId" defaultValue={portfolioId || portfolios[0].id}>
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>{portfolio.name}</option>
              ))}
            </select>
          </label>
        ) : portfolios.length === 1 ? (
          <input type="hidden" name="portfolioId" value={portfolios[0].id} />
        ) : null}
        <PurchaseFields kind={kind} today={today} />
        <FieldError error={state.error} />
        <div className="gw-form-actions gw-span-2">
          <SubmitButton>Add tranche</SubmitButton>
        </div>
      </form>
    </section>
  );
}

export function TrancheForm({
  investmentId,
  kind,
  today,
  defaults,
  mode = "create",
  trancheId,
  sourceId,
  onSaved,
}: {
  investmentId: string;
  kind: Kind;
  today: string;
  defaults?: InvestmentFormDefaults;
  mode?: "create" | "edit" | "clone";
  trancheId?: string;
  sourceId?: string;
  onSaved?: () => void;
}) {
  const serverAction = mode === "edit" ? updateTrancheAction : mode === "clone" ? cloneTrancheAction : addTrancheAction;
  const [state, action] = useActionState(serverAction, initial);
  useEffect(() => {
    if (state.saved) onSaved?.();
  }, [onSaved, state.saved]);
  return (
    <form className="gw-form" action={action}>
      <input type="hidden" name="investmentId" value={investmentId} />
      {trancheId ? <input type="hidden" name="trancheId" value={trancheId} /> : null}
      {sourceId ? <input type="hidden" name="sourceId" value={sourceId} /> : null}
      <input type="hidden" name="kind" value={kind} />
      <PurchaseFields kind={kind} today={today} defaults={defaults} />
      <FieldError error={state.error} />
      <div className="gw-form-actions gw-span-2">
        <SubmitButton>{mode === "edit" ? "Save tranche" : mode === "clone" ? "Clone tranche" : "Add tranche"}</SubmitButton>
      </div>
    </form>
  );
}

export function TrancheDialog({
  mode,
  investmentId,
  kind,
  today,
  tranche,
  onClose,
}: {
  mode: "create" | "edit" | "clone";
  investmentId: string;
  kind: Kind;
  today: string;
  tranche?: {
    id: string;
    startDate: string;
    amount: number;
    units: number | null;
    buyPrice: number | null;
    maturityDate: string | null;
    annualRatePct: number | null;
  };
  onClose: () => void;
}) {
  const defaults = tranche
    ? {
        startDate: tranche.startDate,
        amount: tranche.amount ? String(tranche.amount) : undefined,
        units: tranche.units !== null ? String(tranche.units) : undefined,
        price: tranche.buyPrice !== null ? String(tranche.buyPrice) : undefined,
        principal: tranche.amount ? String(tranche.amount) : undefined,
        annualRate: tranche.annualRatePct !== null ? String(tranche.annualRatePct) : undefined,
        maturityDate: tranche.maturityDate ?? undefined,
        nav: tranche.buyPrice !== null ? String(tranche.buyPrice) : undefined,
      }
    : undefined;
  const title = mode === "edit" ? "Edit tranche" : mode === "clone" ? "Clone tranche" : "Add a tranche";
  return (
    <div className="gw-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="gw-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="gw-modal-close" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true" width="16" height="16"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </button>
        <div className="gw-panel-title">
          <h2>{title}</h2>
        </div>
        <TrancheForm
          investmentId={investmentId}
          kind={kind}
          today={today}
          defaults={defaults}
          mode={mode}
          trancheId={mode === "edit" ? tranche?.id : undefined}
          sourceId={mode === "clone" ? tranche?.id : undefined}
          onSaved={onClose}
        />
      </div>
    </div>
  );
}

export function IntegrationForm({ investments, urls, latestNavs }: { investments: { id: string; name: string; ticker: string | null; kind: Kind }[]; urls: Record<string, string>; latestNavs?: Record<string, { nav: number; date: string } | null> }) {
  return (
    <section className="gw-panel gw-reveal">
      <div className="gw-panel-title">
        <h2>Mutual funds · NAV integration</h2>
        <span>{investments.length}</span>
      </div>
      <div className="gw-integration-scroll">
        <table className="gw-integration-table gw-mutual-fund-table">
          <thead>
            <tr>
              <th scope="col">Investment</th>
              <th scope="col">Latest NAV</th>
              <th scope="col">NAV date</th>
              <th scope="col">Integration URL and actions</th>
            </tr>
          </thead>
          <tbody>
            {investments.map((investment) => (
              <IntegrationRowForm
                key={investment.id}
                investment={investment}
                url={urls[investment.id] ?? ""}
                latestNav={latestNavs?.[investment.id] ?? null}
              />
            ))}
            {!investments.length ? (
              <tr>
                <td className="gw-integration-empty" colSpan={4}>No mutual fund investments yet.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function IntegrationRowForm({ investment, url, latestNav }: { investment: { id: string; name: string; ticker: string | null; kind: Kind }; url: string; latestNav?: { nav: number; date: string } | null }) {
  const [state, action] = useActionState(saveNavIntegrationAction, initial);
  const [value, setValue] = useState(url);
  const [testResult, setTestResult] = useState<{ nav: number; date: string } | null>(latestNav ?? null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  async function testFetch() {
    const trimmed = value.trim();
    if (!trimmed) {
      setTestError("Enter a URL first.");
      setTestResult(null);
      return;
    }
    try {
      setTesting(true);
      setTestError(null);
      const response = await fetch(trimmed, { cache: "no-store" });
      if (!response.ok) throw new Error(`Request failed with status ${response.status}.`);
      const result = parseLatestNav(await response.json());
      if (!result) throw new Error("The endpoint returned no valid NAV value and date.");
      setTestResult(result);
    } catch (error) {
      setTestResult(null);
      setTestError(error instanceof Error ? error.message : "That URL did not return a usable NAV payload.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <tr>
      <td className="gw-integration-investment">
        <strong>{investment.name}</strong>
        {investment.ticker && investment.ticker !== investment.name ? <span>{investment.ticker}</span> : null}
      </td>
      <td className="gw-integration-number">
        {testResult ? `₹${testResult.nav.toLocaleString("en-IN", { maximumFractionDigits: 4 })}` : "—"}
      </td>
      <td>{testResult?.date ?? "—"}</td>
      <td>
        <form className="gw-integration-controls" action={action}>
          <input type="hidden" name="investmentId" value={investment.id} />
          <label className="gw-visually-hidden" htmlFor={`nav-url-${investment.id}`}>NAV URL for {investment.name}</label>
          <input
            id={`nav-url-${investment.id}`}
            name="url"
            type="url"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="https://api.mfapi.in/mf/140225"
          />
          <button type="button" className="gw-mini" onClick={testFetch} disabled={testing}>
            {testing ? "Testing…" : "Test fetch"}
          </button>
          <SubmitButton>Save</SubmitButton>
          {state.error ? <span className="gw-error gw-integration-feedback">{state.error}</span> : null}
          {testError ? <span className="gw-error gw-integration-feedback">{testError}</span> : null}
        </form>
      </td>
    </tr>
  );
}

export function MoveInvestmentForm({ investmentId, portfolios, portfolioId }: { investmentId: string; portfolios: { id: string; name: string }[]; portfolioId: string }) {
  const [state, action] = useActionState(moveInvestmentAction, initial);
  return (
    <form className="gw-form gw-section-gap" action={action} style={{ maxWidth: 420 }}>
      <input type="hidden" name="investmentId" value={investmentId} />
      <label className="gw-field">
        Default portfolio for future holdings
        <select name="portfolioId" defaultValue={portfolioId}>
          {portfolios.map((portfolio) => (
            <option key={portfolio.id} value={portfolio.id}>
              {portfolio.name}
            </option>
          ))}
        </select>
      </label>
      <FieldError error={state.error} />
      <div className="gw-form-actions">
        <SubmitButton>Update default portfolio</SubmitButton>
      </div>
    </form>
  );
}

function SharedTerms({ kind, exitRate, lockin }: { kind: Kind; exitRate?: string; lockin?: string }) {
  if (kind === "fd") return null;
  return (
    <>
      <label className="gw-field">
        Exit load %
        <input name="exitRate" type="number" min="0" max="100" step="0.01" defaultValue={exitRate ?? "0"} />
      </label>
      <label className="gw-field">
        Lock-in, shared by every tranche
        <span className="gw-inline-actions">
          <input name="lockin" type="number" min="0" step="1" defaultValue={lockin ?? "0"} aria-label="Lock-in length" style={{ maxWidth: 120 }} />
          <select name="lockinUnit" defaultValue="days" aria-label="Lock-in unit">
            <option value="days">Days</option>
            <option value="years">Years</option>
          </select>
        </span>
      </label>
    </>
  );
}

function PurchaseFields({ kind, today, defaults }: { kind: Kind; today: string; defaults?: InvestmentFormDefaults }) {
  if (kind === "fd") {
    return (
      <>
        <label className="gw-field">
          Principal
          <input name="principal" type="number" min="0.01" step="0.01" required defaultValue={defaults?.principal} />
        </label>
        <label className="gw-field">
          Annual interest %
          <input name="annualRate" type="number" min="0" max="100" step="0.01" required defaultValue={defaults?.annualRate} />
        </label>
        <label className="gw-field">
          Start date
          <input name="startDate" type="date" defaultValue={defaults?.startDate ?? today} required />
        </label>
        <label className="gw-field">
          Maturity date
          <input name="maturityDate" type="date" required defaultValue={defaults?.maturityDate} />
        </label>
        <p className="gw-note gw-span-2">Interest compounds quarterly and stops on the maturity date.</p>
      </>
    );
  }
  if (kind === "mf") {
    return (
      <>
        <label className="gw-field">
          Start date
          <input name="startDate" type="date" defaultValue={defaults?.startDate ?? today} required />
        </label>
        <label className="gw-field">
          Amount invested
          <input name="amount" type="number" min="0.01" step="0.01" required defaultValue={defaults?.amount} />
        </label>
        <label className="gw-field">
          NAV on that date
          <input name="nav" type="number" min="0" step="0.0001" defaultValue={defaults?.nav} />
        </label>
        <label className="gw-field">
          Units bought
          <input name="units" type="number" min="0" step="0.000001" defaultValue={defaults?.nav ? undefined : defaults?.units} />
        </label>
        <p className="gw-note gw-span-2">Enter the amount and either NAV or units. The missing figure is calculated.</p>
      </>
    );
  }
  return (
    <>
      <label className="gw-field">
        Purchase date
        <input name="startDate" type="date" defaultValue={defaults?.startDate ?? today} required />
      </label>
      <label className="gw-field">
        Quantity
        <input name="quantity" type="number" min="0.000001" step="0.000001" required defaultValue={defaults?.quantity} />
      </label>
      <label className="gw-field">
        Price per unit
        <input name="price" type="number" min="0.0001" step="0.0001" required defaultValue={defaults?.price} />
      </label>
      <p className="gw-note gw-span-2">The amount invested is quantity times the price.</p>
    </>
  );
}

export function ValuationForm({ investmentId, today }: { investmentId: string; today: string }) {
  const [state, action] = useActionState(addValuationAction, initial);
  return (
    <section className="gw-panel gw-reveal">
      <div className="gw-panel-title">
        <h2>Latest price</h2>
      </div>
      <form className="gw-form" action={action}>
        <input type="hidden" name="investmentId" value={investmentId} />
        <label className="gw-field">
          NAV or price
          <input name="price" type="number" min="0.0001" step="0.0001" required />
        </label>
        <label className="gw-field">
          Applies on
          <input name="asOf" type="date" defaultValue={today} required />
        </label>
        <FieldError error={state.error} />
        <div className="gw-form-actions gw-span-2">
          <SubmitButton>Save price</SubmitButton>
        </div>
      </form>
    </section>
  );
}

export function RedeemForm({
  investmentId,
  kind,
  today,
  exitRatePct,
  defaultNav,
  holdings,
  fdHoldings,
  redemptions,
}: {
  investmentId: string;
  kind: Kind;
  today: string;
  exitRatePct: number;
  defaultNav: number | null;
  holdings: { id: string; startDate: string; units: number; lockEnd: string }[];
  fdHoldings: { id: string; startDate: string; principal: number; annualRatePct: number; maturityDate: string }[];
  redemptions: { trancheId: string; date: string; units: number }[];
}) {
  const [state, action] = useActionState(redeemAction, initial);
  const [date, setDate] = useState(today);
  const [nav, setNav] = useState(defaultNav ? String(defaultNav) : "");
  const [units, setUnits] = useState("");
  const [amount, setAmount] = useState("");
  const [cash, setCash] = useState("");
  const [full, setFull] = useState(false);

  const preview = useMemo(() => {
    if (kind === "fd") {
      const lots = fdLotsOn(fdHoldings, redemptions, date);
      const total = lots
        .filter((lot) => date >= lot.startDate && lot.principalRemaining > 0)
        .reduce((sum, lot) => sum + fdValueAt(lot, date), 0);
      if (full) {
        const allocated = allocateFdRedemption({ lots, cash: total, date });
        return { total, allocated };
      }
      const parsed = Number(cash);
      if (!cash.trim() || !Number.isFinite(parsed)) return { total, allocated: null };
      return { total, allocated: allocateFdRedemption({ lots, cash: parsed, date }) };
    }
    const lots = securityLotsOn(holdings, redemptions, date);
    const navValue = Number(nav);
    const unitsValue = units.trim() ? Number(units) : null;
    const amountValue = amount.trim() ? Number(amount) : null;
    if (!nav.trim() || !Number.isFinite(navValue)) return { total: null, allocated: null, hint: "Enter the NAV to preview the exit load." };
    const derived = unitsFromRedemption({
      nav: navValue,
      units: unitsValue !== null && Number.isFinite(unitsValue) ? unitsValue : null,
      amount: amountValue !== null && Number.isFinite(amountValue) ? amountValue : null,
    });
    if (!derived.ok) return { total: null, allocated: null, hint: derived.error };
    return {
      total: null,
      allocated: allocateSecurityRedemption({
        lots,
        units: derived.units,
        nav: navValue,
        date,
        exitRatePct,
      }),
      hint: "",
    };
  }, [amount, cash, date, exitRatePct, fdHoldings, full, holdings, kind, nav, redemptions, units]);

  return (
    <section className="gw-panel gw-reveal">
      <div className="gw-panel-title">
        <h2>Record a redemption</h2>
      </div>
      <form className="gw-form" action={action}>
        <input type="hidden" name="investmentId" value={investmentId} />
        <input type="hidden" name="kind" value={kind} />
        <label className="gw-field">
          Redemption date
          <input name="date" type="date" value={date} required onChange={(event) => setDate(event.target.value)} />
        </label>
        {kind === "fd" ? (
          <>
            <label className="gw-field">
              Amount withdrawn
              <input
                name="cash"
                type="number"
                min="0.01"
                step="0.01"
                value={cash}
                disabled={full}
                required={!full}
                onChange={(event) => setCash(event.target.value)}
              />
            </label>
            <label className="gw-check gw-span-2">
              <input name="full" type="checkbox" checked={full} onChange={(event) => setFull(event.target.checked)} />
              Withdraw the full accrued value{preview.total ? ` (${inr(preview.total)})` : ""}
            </label>
          </>
        ) : (
          <>
            <label className="gw-field">
              NAV or price
              <input name="nav" type="number" min="0.0001" step="0.0001" required value={nav} onChange={(event) => setNav(event.target.value)} />
            </label>
            <label className="gw-field">
              Units
              <input name="units" type="number" min="0" step="0.000001" value={units} onChange={(event) => setUnits(event.target.value)} />
            </label>
            <label className="gw-field">
              Or amount
              <input name="amount" type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
            </label>
          </>
        )}
        <div className="gw-preview gw-span-2">
          {preview.allocated?.ok ? (
            <>
              <p>
                Gross {inr(preview.allocated.gross)} · exit load {inr(preview.allocated.exitLoad)} · net{" "}
                {inr(preview.allocated.net)}
              </p>
              {preview.allocated.allocations.map((row) => {
                const holding = holdings.find((item) => item.id === row.trancheId) ?? fdHoldings.find((item) => item.id === row.trancheId);
                return (
                  <p key={row.trancheId}>
                    {holding ? formatDate(holding.startDate) : "Tranche"} · {kind === "fd" ? inr(row.units) : `${formatUnits(row.units)} units`} · load{" "}
                    {inr(row.exitLoad)}
                  </p>
                );
              })}
              {kind !== "fd" ? (
                <p>Oldest tranches are used first. Exit load applies only while that tranche is still in its lock-in.</p>
              ) : null}
            </>
          ) : preview.allocated && !preview.allocated.ok ? (
            <p>{preview.allocated.error}</p>
          ) : (
            <p>{preview.hint ?? "Enter the amount to preview how the withdrawal is split."}</p>
          )}
        </div>
        <FieldError error={state.error} />
        <div className="gw-form-actions gw-span-2">
          <SubmitButton>Record redemption</SubmitButton>
        </div>
      </form>
    </section>
  );
}
