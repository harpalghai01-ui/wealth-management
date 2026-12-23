import type { Kind } from "./types";

export const investmentKinds: Kind[] = ["mf", "stock", "etf", "fd"];

export function selectedPortfolioIds(allIds: string[], raw: string | undefined): string[] {
  if (raw === undefined) return allIds;
  if (raw === "none" || raw.trim() === "") return [];
  const wanted = new Set(
    raw
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  return allIds.filter((id) => wanted.has(id));
}

export function portfolioSelectionHref(allIds: string[], selectedIds: string[], base = "/portfolios") {
  const selected = allIds.filter((id) => selectedIds.includes(id));
  if (selected.length === 0) return `${base}?ids=none`;
  if (selected.length === allIds.length) return base;
  if (base === "/portfolios" && selected.length === 1) return `/portfolios/${selected[0]}`;
  return `${base}?ids=${selected.join(",")}`;
}

export function selectedKinds(raw: string | undefined): Kind[] {
  if (raw === undefined) return [...investmentKinds];
  if (raw === "none" || raw.trim() === "") return [];
  const wanted = new Set(
    raw
      .split(",")
      .map((kind) => kind.trim())
      .filter(Boolean),
  );
  return investmentKinds.filter((kind) => wanted.has(kind));
}

export function selectedSchemeIds(allIds: string[], raw: string | undefined): string[] {
  if (raw === undefined) return allIds;
  if (raw === "none" || raw.trim() === "") return [];
  const wanted = new Set(
    raw
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  return allIds.filter((id) => wanted.has(id));
}

export function portfolioPageHref(allIds: string[], selectedIds: string[], kinds: Kind[], schemes: string[] = allIds) {
  const href = portfolioSelectionHref(allIds, selectedIds);
  const extra: string[] = [];
  if (kinds.length !== investmentKinds.length) {
    extra.push(`kinds=${kinds.length ? kinds.join(",") : "none"}`);
  }
  if (schemes.length !== allIds.length) {
    extra.push(`schemes=${schemes.length ? schemes.join(",") : "none"}`);
  }
  if (!extra.length) return href;
  const join = href.includes("?") ? "&" : "?";
  return `${href}${join}${extra.join("&")}`;
}

export function portfolioExportHref(allPortfolioIds: string[], selectedIds: string[], kinds: Kind[], schemes: string[] = allPortfolioIds) {
  const href = portfolioSelectionHref(allPortfolioIds, selectedIds);
  const extra: string[] = [];
  if (kinds.length !== investmentKinds.length) {
    extra.push(`kinds=${kinds.length ? kinds.join(",") : "none"}`);
  }
  const schemeList = schemes.length === 0 ? "none" : schemes.join(",");
  extra.push(`schemes=${schemeList}`);
  const join = href.includes("?") ? "&" : "?";
  return `${href}${join}${extra.join("&")}`;
}
