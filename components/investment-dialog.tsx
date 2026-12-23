"use client";

import { X } from "lucide-react";
import { CreateInvestmentForm, type InvestmentFormDefaults } from "@/components/forms";
import type { InvestmentView } from "@/lib/portfolio";
import type { Kind } from "@/lib/types";

export function investmentDefaults(investment: InvestmentView): InvestmentFormDefaults {
  const first = [...investment.tranches].sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const base: InvestmentFormDefaults = {
    portfolioId: investment.portfolioId,
    kind: investment.kind,
    name: investment.name,
    ticker: investment.ticker ?? "",
    exitRate: String(investment.exitRatePct),
    lockin: String(investment.lockinDays),
    startDate: first?.startDate,
  };
  if (!first) return base;
  if (investment.kind === "fd") {
    return {
      ...base,
      principal: String(first.amount),
      annualRate: first.annualRatePct !== null ? String(first.annualRatePct) : "",
      maturityDate: first.maturityDate ?? "",
    };
  }
  if (investment.kind === "mf") {
    return {
      ...base,
      amount: String(first.amount),
      nav: first.buyPrice !== null ? String(first.buyPrice) : "",
    };
  }
  return {
    ...base,
    quantity: first.units !== null ? String(first.units) : "",
    price: first.buyPrice !== null ? String(first.buyPrice) : "",
  };
}

export function InvestmentDialog({
  mode,
  investment,
  portfolios,
  portfolioId,
  today,
  onClose,
}: {
  mode: "create" | "edit" | "clone";
  investment?: InvestmentView;
  portfolios: { id: string; name: string }[];
  portfolioId: string;
  today: string;
  onClose: () => void;
}) {
  const defaults = investment ? investmentDefaults(investment) : undefined;
  const title = mode === "edit" ? "Edit investment" : mode === "clone" ? "Clone investment" : "Add an investment";
  const submitLabel = mode === "edit" ? "Save changes" : mode === "clone" ? "Clone investment" : "Add investment";
  const note =
    mode === "clone"
      ? "Change any of these details before the copy is saved. Extra tranches are copied when the type stays the same."
      : mode === "edit"
        ? "This updates the investment and its first tranche."
        : undefined;
  return (
    <div className="gw-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="gw-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="gw-modal-close" aria-label="Close" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
        <CreateInvestmentForm
          key={`${mode}-${investment?.id ?? "new"}-${investment?.kind ?? ""}`}
          embedded
          mode={mode}
          title={title}
          submitLabel={submitLabel}
          note={note}
          portfolioId={defaults?.portfolioId ?? portfolioId}
          portfolios={portfolios}
          today={today}
          defaults={defaults}
          investmentId={mode === "edit" ? investment?.id : undefined}
          sourceId={mode === "clone" ? investment?.id : undefined}
          onSaved={onClose}
        />
      </div>
    </div>
  );
}

export type DialogMode = "create" | "edit" | "clone";
export type DialogKind = Kind;
