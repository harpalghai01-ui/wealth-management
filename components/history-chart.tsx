"use client";

import { Check, Copy, LineChart, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDate, inr } from "@/lib/format";
import type { HistoryPoint } from "@/lib/history";
import type { Kind } from "@/lib/types";

type ChartMode = "investment" | "portfolio";

export function HistoryChartButton({
  mode = "investment",
  investmentId,
  investmentName,
  kind,
}: {
  mode?: ChartMode;
  investmentId?: string;
  investmentName?: string;
  kind?: Kind;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [points, setPoints] = useState<HistoryPoint[] | null>(null);
  const closeChart = useCallback(() => setOpen(false), []);

  async function showChart() {
    setOpen(true);
    if (points) return;
    setLoading(true);
    setError("");
    try {
      const path = mode === "portfolio"
        ? "/api/history/portfolio"
        : `/api/history/investments/${encodeURIComponent(investmentId ?? "")}`;
      const response = await fetch(path, { cache: "no-store", credentials: "same-origin" });
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) {
        throw new Error(response.status === 401
          ? "Your session has expired. Sign in again to view history."
          : `History request returned an unexpected response (HTTP ${response.status}).`);
      }
      const result = await response.json() as { points?: HistoryPoint[]; error?: string };
      if (!response.ok || !Array.isArray(result.points)) {
        throw new Error(result.error ?? "Unable to load investment history.");
      }
      setPoints(result.points);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load investment history.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        className="gw-history-trigger"
        type="button"
        onClick={showChart}
        aria-label={mode === "portfolio" ? "View portfolio value history" : `View ${investmentName ?? "investment"} history`}
        title="View value history"
      >
        <LineChart size={16} aria-hidden="true" />
      </button>
      {open ? (
        <HistoryChartDialog
          title={mode === "portfolio" ? "Overall portfolio value" : investmentName ?? "Investment value"}
          aggregate={mode === "portfolio"}
          kind={kind}
          points={points ?? []}
          loading={loading}
          error={error}
          onClose={closeChart}
        />
      ) : null}
    </>
  );
}

function CopyValue({ value, label }: { value: number; label: string }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      setError(false);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setError(true);
    }
  }
  return (
    <span className="gw-history-copy-value">
      {value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
      <button type="button" onClick={copy} aria-label={`Copy ${label} numeric value`} title={error ? "Copy failed" : copied ? "Copied" : `Copy ${label}`}>
        {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      </button>
    </span>
  );
}

function HistoryChartDialog({
  title,
  aggregate,
  kind,
  points,
  loading,
  error,
  onClose,
}: {
  title: string;
  aggregate: boolean;
  kind?: Kind;
  points: HistoryPoint[];
  loading: boolean;
  error: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const chart = useMemo(() => {
    const width = 1200;
    const height = 510;
    const margin = { top: 35, right: 32, bottom: 76, left: 132 };
    const values = points.flatMap((point) => [point.marketValue, point.investedValue]).filter(Number.isFinite);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    const padding = (max - min) * 0.12 || Math.max(max * 0.05, 1);
    const low = Math.max(0, min - padding);
    const high = max + padding;
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const coords = points.map((point, index) => ({
      ...point,
      x: margin.left + (points.length <= 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth),
      y: margin.top + ((high - point.marketValue) / (high - low)) * plotHeight,
      investedY: margin.top + ((high - point.investedValue) / (high - low)) * plotHeight,
    }));
    const path = coords.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
    const investedPath = coords.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.investedY}`).join(" ");
    const ticks = Array.from({ length: 5 }, (_, index) => ({
      value: high - (index / 4) * (high - low),
      y: margin.top + (index / 4) * plotHeight,
    }));
    const dateIndexes = points.length > 1
      ? [...new Set([0, Math.round((points.length - 1) / 4), Math.round((points.length - 1) / 2), Math.round((3 * (points.length - 1)) / 4), points.length - 1])]
      : points.length ? [0] : [];
    return { width, height, margin, coords, path, investedPath, ticks, dateIndexes };
  }, [points]);

  const active = activeIndex === null ? null : chart.coords[activeIndex] ?? null;
  const activeStyle = active ? {
    left: `${Math.min(85, Math.max(15, (active.x / chart.width) * 100))}%`,
    top: `${(active.y / chart.height) * 100}%`,
    transform: active.y < chart.height * 0.3
      ? "translate(-50%, 12px)"
      : "translate(-50%, calc(-100% - 12px))",
  } : undefined;

  return (
    <div className="gw-history-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="gw-history-dialog" role="dialog" aria-modal="true" aria-label={`${title} chart`}>
        <header className="gw-history-header">
          <div>
            <p>Historical daily values · Last 120 days</p>
            <h2>{title}</h2>
          </div>
          <button type="button" className="gw-history-close" onClick={onClose} aria-label="Close chart">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="gw-history-axis-labels">
          <span>Current market value</span>
          <span>{aggregate ? "Consolidated across all portfolios" : kind === "fd" ? "Accrued deposit value" : kind === "mf" ? "NAV and value" : "Closing price and value"}</span>
        </div>
        {loading ? <p className="gw-history-message">Loading daily history…</p> : null}
        {error ? <p className="gw-error gw-history-message" role="alert">{error}</p> : null}
        {!loading && !error && !points.length ? (
          <p className="gw-history-message">No historical prices are available for this period.</p>
        ) : null}
        {!loading && !error && points.length ? (
          <div className="gw-history-scroll">
            <div className="gw-history-canvas">
              <svg
                className="gw-history-svg"
                viewBox={`0 0 ${chart.width} ${chart.height}`}
                role="img"
                aria-label={`${title} daily market value chart`}
              >
                {chart.ticks.map((tick) => (
                  <g key={tick.y}>
                    <line x1={chart.margin.left} x2={chart.width - chart.margin.right} y1={tick.y} y2={tick.y} className="gw-history-gridline" />
                    <text x={chart.margin.left - 12} y={tick.y + 4} textAnchor="end" className="gw-history-axis-text">
                      {inr(tick.value)}
                    </text>
                  </g>
                ))}
                {chart.coords.length ? (
                  <>
                    <path d={chart.investedPath} className="gw-history-invested-line" />
                    <text
                      x={chart.width - chart.margin.right - 4}
                      y={chart.coords[chart.coords.length - 1].investedY - 8}
                      textAnchor="end"
                      className="gw-history-invested-label"
                    >
                      Invested {inr(chart.coords[chart.coords.length - 1].investedValue)}
                    </text>
                    <text
                      x={chart.margin.left - 12}
                      y={chart.coords[chart.coords.length - 1].investedY + 4}
                      textAnchor="end"
                      className="gw-history-axis-text gw-history-invested-axis-value"
                    >
                      {inr(chart.coords[chart.coords.length - 1].investedValue)}
                    </text>
                  </>
                ) : null}
                <line
                  x1={chart.margin.left}
                  x2={chart.width - chart.margin.right}
                  y1={chart.height - chart.margin.bottom}
                  y2={chart.height - chart.margin.bottom}
                  className="gw-history-axis-line"
                />
                <path d={chart.path} className="gw-history-line" />
                {chart.coords.map((point, index) => (
                  <circle
                    key={point.date}
                    cx={point.x}
                    cy={point.y}
                    r={activeIndex === index ? 6 : 4}
                    className={`gw-history-dot${point.marketValue >= point.investedValue ? " is-profitable" : " is-loss"}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${formatDate(point.date)}: market value ${inr(point.marketValue)}, invested ${inr(point.investedValue)}, profit or loss ${inr(point.profitLoss)}${point.nav === null ? "" : `, NAV/price ${point.nav}`}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onFocus={() => setActiveIndex(index)}
                    onClick={() => setActiveIndex(index)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setActiveIndex(index);
                      }
                    }}
                  >
                    <title>{formatDate(point.date)} · {inr(point.marketValue)}</title>
                  </circle>
                ))}
                {chart.dateIndexes.map((index) => {
                  const point = chart.coords[index];
                  return (
                    <text key={point.date} x={point.x} y={chart.height - 35} textAnchor="middle" className="gw-history-axis-text">
                      {formatDate(point.date)}
                    </text>
                  );
                })}
                <text x={chart.width / 2} y={chart.height - 8} textAnchor="middle" className="gw-history-axis-text">Date</text>
              </svg>
              {active ? (
                <div className="gw-history-tooltip" style={activeStyle}>
                  <strong>{formatDate(active.date)}</strong>
                  {!aggregate && active.nav !== null ? (
                    <span>NAV / price: <CopyValue value={active.nav} label="NAV or price" /></span>
                  ) : null}
                  <span>Current market value: <CopyValue value={active.marketValue} label="current market value" /></span>
                  <span>Invested amount: <CopyValue value={active.investedValue} label="invested amount" /></span>
                  <span className={active.profitLoss >= 0 ? "gw-history-profit" : "gw-history-loss"}>
                    Profit/Loss: <CopyValue value={active.profitLoss} label="profit or loss" />
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
        <p className="gw-history-footnote">
          Hover over or select a hollow point to inspect its value. {kind === "fd" ? "Fixed deposits use accrued value." : ""}
        </p>
      </section>
    </div>
  );
}
