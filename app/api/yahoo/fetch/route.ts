import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { upsertYahooPrices, yahooTickerForInvestment } from "@/lib/db";
import { fetchYahooPrices } from "@/lib/yahoo-finance";

export async function POST(request: Request) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let payload: { ticker?: unknown; investmentId?: unknown; period?: unknown; start?: unknown; end?: unknown };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ error: "Send a JSON body containing a ticker or investmentId." }, { status: 400 });
  }
  try {
    let ticker = String(payload.ticker ?? "").trim();
    let investmentId = String(payload.investmentId ?? "").trim();
    if (investmentId) ticker = yahooTickerForInvestment(investmentId).ticker;
    if (!ticker) return NextResponse.json({ error: "Provide a ticker or investmentId." }, { status: 400 });
    const start = payload.start ? String(payload.start) : undefined;
    const end = payload.end ? String(payload.end) : undefined;
    if ((start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) || (end && !/^\d{4}-\d{2}-\d{2}$/.test(end))) {
      return NextResponse.json({ error: "Use YYYY-MM-DD for the start and end dates." }, { status: 400 });
    }
    const period = payload.period ? String(payload.period) : undefined;
    const prices = await fetchYahooPrices(ticker, { period, start, end });
    if (investmentId && prices.length) {
      investmentId = yahooTickerForInvestment(investmentId).id;
      upsertYahooPrices(investmentId, prices);
    }
    return NextResponse.json({ ticker, prices });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Yahoo Finance fetch failed.";
    return NextResponse.json({ error: message }, { status: message.includes("not found") ? 404 : 502 });
  }
}
