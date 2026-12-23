"use client";

import { useRouter } from "next/navigation";
import { deletePortfolioAction } from "@/app/actions";
import { DeleteControl } from "@/components/delete-control";
import { portfolioSelectionHref } from "@/lib/selection";

export function PortfolioSwitcher({
  portfolios,
  selectedIds,
  basePath = "/portfolios",
  allowDelete = true,
}: {
  portfolios: { id: string; name: string }[];
  selectedIds: string[];
  basePath?: string;
  allowDelete?: boolean;
}) {
  const router = useRouter();
  const allIds = portfolios.map((portfolio) => portfolio.id);
  const selected = new Set(selectedIds);
  const allOn = allIds.length > 0 && allIds.every((id) => selected.has(id));

  function toggle(id: string) {
    const next = allIds.filter((portfolioId) => (portfolioId === id ? !selected.has(portfolioId) : selected.has(portfolioId)));
    router.push(portfolioSelectionHref(allIds, next, basePath));
  }

  if (!portfolios.length) {
    return <p className="gw-note">Create a portfolio to start choosing what to view.</p>;
  }

  return (
    <div className="gw-switch" role="group" aria-label="Portfolios to include">
      <button type="button" aria-pressed={allOn} onClick={() => router.push(basePath)}>
        All
      </button>
      {portfolios.map((portfolio) => (
        <span className="gw-switch-item" key={portfolio.id}>
          <button type="button" aria-pressed={selected.has(portfolio.id)} onClick={() => toggle(portfolio.id)}>
            {portfolio.name}
          </button>
          {allowDelete ? (
            <DeleteControl
              action={deletePortfolioAction}
              label="Delete"
              confirm={`Delete ${portfolio.name} and everything in it?`}
              fields={{ portfolioId: portfolio.id }}
            />
          ) : null}
        </span>
      ))}
    </div>
  );
}
