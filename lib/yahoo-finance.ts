import { spawn } from "node:child_process";
import path from "node:path";

export type YahooPrice = {
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number;
  adjClose: number | null;
  volume: number | null;
};

type FetchResult = { ticker: string; prices: YahooPrice[]; error?: string };

function pythonCommand() {
  const executable = process.env.YAHOO_PYTHON;
  if (executable) return { executable, args: [] as string[] };
  if (process.platform === "win32") return { executable: "py", args: ["-3"] };
  return { executable: "python3", args: [] as string[] };
}

async function callYahooService(payload: Record<string, unknown>) {
  const python = pythonCommand();
  const script = path.join(process.cwd(), "scripts", "yahoo_finance.py");
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const child = spawn(python.executable, [...python.args, script], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, payload.mode === "batch" ? 120_000 : 45_000);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`Unable to start the Yahoo Finance Python service: ${error.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error("Yahoo Finance request timed out. The last saved prices remain in use."));
        return;
      }
      let response: Record<string, unknown>;
      try {
        response = JSON.parse(stdout) as Record<string, unknown>;
      } catch {
        reject(new Error(`Yahoo Finance service returned invalid output${stderr ? `: ${stderr.trim()}` : "."}`));
        return;
      }
      if (code !== 0 || response.ok !== true) {
        reject(new Error(String(response.error || stderr.trim() || "Yahoo Finance request failed.")));
        return;
      }
      resolve(response);
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

function parsePrices(value: unknown): YahooPrice[] {
  if (!Array.isArray(value)) throw new Error("Yahoo Finance service returned an invalid price list.");
  return value.map((row): YahooPrice => {
    if (!row || typeof row !== "object") throw new Error("Yahoo Finance service returned an invalid price row.");
    const item = row as Record<string, unknown>;
    const date = String(item.date ?? "");
    const close = Number(item.close);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(close) || close <= 0) {
      throw new Error("Yahoo Finance service returned an invalid closing price.");
    }
    const optionalNumber = (field: unknown) => {
      if (field === null || field === undefined) return null;
      const number = Number(field);
      return Number.isFinite(number) ? number : null;
    };
    return {
      date,
      open: optionalNumber(item.open),
      high: optionalNumber(item.high),
      low: optionalNumber(item.low),
      close,
      adjClose: optionalNumber(item.adjClose),
      volume: optionalNumber(item.volume),
    };
  });
}

export async function fetchYahooPrices(
  ticker: string,
  options: { period?: string; start?: string; end?: string } = {},
): Promise<YahooPrice[]> {
  const result = await callYahooService({ mode: "fetch", ticker, ...options });
  return parsePrices(result.prices);
}

export async function fetchYahooBatch(
  tickers: { ticker: string; start?: string }[],
  options: { period?: string; end?: string } = {},
): Promise<FetchResult[]> {
  const result = await callYahooService({ mode: "batch", tickers, ...options });
  if (!Array.isArray(result.results)) throw new Error("Yahoo Finance service returned an invalid batch result.");
  return result.results.map((entry): FetchResult => {
    if (!entry || typeof entry !== "object") throw new Error("Yahoo Finance service returned an invalid batch item.");
    const item = entry as Record<string, unknown>;
    return {
      ticker: String(item.ticker ?? ""),
      prices: parsePrices(item.prices),
      ...(item.error ? { error: String(item.error) } : {}),
    };
  });
}
