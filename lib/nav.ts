export type LatestNav = { nav: number; date: string };
export type NavPrice = { nav: number; date: string };

export function normalizeNavHistoryUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.hostname.toLowerCase() === "api.mfapi.in") {
      url.pathname = url.pathname.replace(/\/latest\/?$/i, "").replace(/\/+$/, "") || "/";
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    return value;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseNavDate(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const rawDate = String(value).trim();
  if (!rawDate) return null;

  const dayMonthYear = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(rawDate);
  if (dayMonthYear) {
    const [, dayText, monthText, yearText] = dayMonthYear;
    const day = Number(dayText);
    const month = Number(monthText);
    const year = Number(yearText);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      return date.toISOString().slice(0, 10);
    }
    return null;
  }

  const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
  if (isoDate) {
    const [, yearText, monthText, dayText] = isoDate;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
      ? rawDate
      : null;
  }

  const date = typeof value === "number" ? new Date(value) : new Date(rawDate);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

export function parseLatestNav(payload: unknown): LatestNav | null {
  let values: unknown[];
  if (Array.isArray(payload)) {
    values = payload;
  } else if (isRecord(payload) && Array.isArray(payload.data)) {
    values = payload.data;
  } else if (isRecord(payload) && Array.isArray(payload.results)) {
    values = payload.results;
  } else if (isRecord(payload) && Array.isArray(payload.records)) {
    values = payload.records;
  } else {
    values = [payload];
  }

  for (const entry of values) {
    if (!isRecord(entry)) continue;
    const nav = Number(
      entry.nav ??
        entry.latestNav ??
        entry.price ??
        entry.value ??
        entry.navValue ??
        entry.currentNav ??
        entry.latest ??
        entry.lastNav,
    );
    const date = parseNavDate(
      entry.date ??
        entry.asOf ??
        entry.timestamp ??
        entry.updatedAt ??
        entry.updated_at ??
        entry.last_updated ??
        entry.latestDate,
    );
    if (Number.isFinite(nav) && nav > 0 && date) return { nav, date };
  }
  return null;
}

export function parseNavHistory(payload: unknown): NavPrice[] {
  const values = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.data)
      ? payload.data
      : isRecord(payload) && Array.isArray(payload.results)
        ? payload.results
        : isRecord(payload) && Array.isArray(payload.records)
          ? payload.records
          : [payload];
  const history = new Map<string, number>();
  for (const entry of values) {
    if (!isRecord(entry)) continue;
    const nav = Number(entry.nav ?? entry.latestNav ?? entry.price ?? entry.value);
    const date = parseNavDate(entry.date ?? entry.asOf ?? entry.timestamp ?? entry.latestDate);
    if (Number.isFinite(nav) && nav > 0 && date) history.set(date, nav);
  }
  return [...history].map(([date, nav]) => ({ date, nav })).sort((a, b) => a.date.localeCompare(b.date));
}
