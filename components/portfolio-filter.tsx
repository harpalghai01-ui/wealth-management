"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { kindLabel } from "@/lib/format";
import { investmentKinds, portfolioPageHref } from "@/lib/selection";
import type { Kind } from "@/lib/types";

export function PortfolioFilter({
  portfolios,
  selectedIds,
  kinds,
}: {
  portfolios: { id: string; name: string }[];
  selectedIds: string[];
  kinds: Kind[];
}) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const allIds = portfolios.map((portfolio) => portfolio.id);
  const selected = new Set(selectedIds);
  const allOn = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const label = allOn
    ? "All portfolios"
    : selectedIds.length === 0
      ? "No portfolios"
      : selectedIds.length === 1
        ? (portfolios.find((portfolio) => portfolio.id === selectedIds[0])?.name ?? "1 portfolio")
        : `${selectedIds.length} portfolios`;

  useEffect(() => {
    function close(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function choose(next: string[]) {
    router.push(portfolioPageHref(allIds, next, kinds));
  }

  function toggle(id: string) {
    choose(allIds.filter((portfolioId) => (portfolioId === id ? !selected.has(portfolioId) : selected.has(portfolioId))));
  }

  return (
    <div className="gw-filter" ref={root}>
      <button type="button" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen((value) => !value)}>
        <span>Portfolios</span>
        <strong>{label}</strong>
      </button>
      {open ? (
        <div className="gw-filter-menu" role="listbox" aria-multiselectable="true" aria-label="Portfolios to include">
          <label className="gw-check">
            <input type="checkbox" checked={allOn} onChange={() => choose(allOn ? [] : allIds)} />
            All
          </label>
          {portfolios.map((portfolio) => (
            <label className="gw-check" key={portfolio.id}>
              <input
                type="checkbox"
                checked={selected.has(portfolio.id)}
                onChange={() => toggle(portfolio.id)}
              />
              {portfolio.name}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function KindFilter({
  portfolios,
  selectedIds,
  kinds,
}: {
  portfolios: { id: string; name: string }[];
  selectedIds: string[];
  kinds: Kind[];
}) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const allIds = portfolios.map((portfolio) => portfolio.id);
  const selected = new Set(kinds);
  const allOn = investmentKinds.every((kind) => selected.has(kind));
  const label = allOn
    ? "All types"
    : kinds.length === 0
      ? "No types"
      : kinds.length === 1
        ? kindLabel[kinds[0]]
        : `${kinds.length} types`;

  useEffect(() => {
    function close(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function choose(next: Kind[]) {
    router.push(portfolioPageHref(allIds, selectedIds, investmentKinds.filter((kind) => next.includes(kind))));
  }

  function toggle(kind: Kind) {
    choose(investmentKinds.filter((item) => (item === kind ? !selected.has(item) : selected.has(item))));
  }

  return (
    <div className="gw-filter" ref={root}>
      <button type="button" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen((value) => !value)}>
        <span>Type</span>
        <strong>{label}</strong>
      </button>
      {open ? (
        <div className="gw-filter-menu" role="listbox" aria-multiselectable="true" aria-label="Investment types to include">
          <label className="gw-check">
            <input type="checkbox" checked={allOn} onChange={() => choose(allOn ? [] : [...investmentKinds])} />
            All
          </label>
          {investmentKinds.map((kind) => (
            <label className="gw-check" key={kind}>
              <input type="checkbox" checked={selected.has(kind)} onChange={() => toggle(kind)} />
              {kindLabel[kind]}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function SchemeFilter({
  portfolios,
  investments,
  selectedIds,
  kinds,
  selectedSchemeIds,
}: {
  portfolios: { id: string; name: string }[];
  investments: { id: string; name: string }[];
  selectedIds: string[];
  kinds: Kind[];
  selectedSchemeIds: string[];
}) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const allPortfolioIds = portfolios.map((portfolio) => portfolio.id);
  const allInvestments = investments.map((investment) => investment.id);
  const selected = new Set(selectedSchemeIds);
  const allOn = allInvestments.length > 0 && allInvestments.every((id) => selected.has(id));
  const label = allOn
    ? "All schemes"
    : selectedSchemeIds.length === 0
      ? "No schemes"
      : selectedSchemeIds.length === 1
        ? (investments.find((investment) => investment.id === selectedSchemeIds[0])?.name ?? "1 scheme")
        : `${selectedSchemeIds.length} schemes`;

  useEffect(() => {
    function close(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function choose(next: string[]) {
    router.push(portfolioPageHref(allPortfolioIds, selectedIds, kinds, next));
  }

  function toggle(id: string) {
    choose(allInvestments.filter((investmentId) => (investmentId === id ? !selected.has(investmentId) : selected.has(investmentId))));
  }

  return (
    <div className="gw-filter" ref={root}>
      <button type="button" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen((value) => !value)}>
        <span>Scheme</span>
        <strong>{label}</strong>
      </button>
      {open ? (
        <div className="gw-filter-menu" role="listbox" aria-multiselectable="true" aria-label="Schemes to include">
          <label className="gw-check">
            <input type="checkbox" checked={allOn} onChange={() => choose(allOn ? [] : allInvestments)} />
            All
          </label>
          {investments.map((investment) => (
            <label className="gw-check" key={investment.id}>
              <input
                type="checkbox"
                checked={selected.has(investment.id)}
                onChange={() => toggle(investment.id)}
              />
              {investment.name}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}
