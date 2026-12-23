export function inr(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export function pct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const shown = value * 100;
  return `${shown > 0 ? "+" : ""}${shown.toFixed(2)}%`;
}

export function multiple(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toFixed(3)}x`;
}

export function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatUnits(value: number): string {
  return value.toLocaleString("en-IN", { maximumFractionDigits: 6 });
}

export function formatPrice(value: number): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function monthLabel(yearMonth: string): string {
  const [year, month] = yearMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

export function tone(value: number | null): string | undefined {
  if (value === null || !Number.isFinite(value) || Math.abs(value) < 1e-9) return undefined;
  return value > 0 ? "gw-positive" : "gw-negative";
}

export const kindLabel: Record<string, string> = {
  mf: "Mutual fund",
  stock: "Stock",
  etf: "ETF",
  fd: "Fixed deposit",
};
