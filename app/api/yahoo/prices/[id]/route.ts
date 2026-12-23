import { NextResponse, type NextRequest } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getYahooPriceHistory, InputError, yahooTickerForInvestment } from "@/lib/db";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await params;
  const start = request.nextUrl.searchParams.get("start") ?? undefined;
  const end = request.nextUrl.searchParams.get("end") ?? undefined;
  const rawLimit = request.nextUrl.searchParams.get("limit");
  const limit = rawLimit ? Number(rawLimit) : undefined;
  if ((start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) || (end && !/^\d{4}-\d{2}-\d{2}$/.test(end))) {
    return NextResponse.json({ error: "Use YYYY-MM-DD for the start and end dates." }, { status: 400 });
  }
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 10_000)) {
    return NextResponse.json({ error: "Limit must be an integer from 1 to 10000." }, { status: 400 });
  }
  try {
    const instrument = yahooTickerForInvestment(id);
    const prices = getYahooPriceHistory(id, { start, end, limit });
    return NextResponse.json({ investmentId: instrument.id, ticker: instrument.ticker, prices });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve Yahoo Finance prices.";
    return NextResponse.json({ error: message }, { status: error instanceof InputError ? 404 : 500 });
  }
}
