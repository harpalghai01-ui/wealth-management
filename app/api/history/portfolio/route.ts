import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { todayISO } from "@/lib/calc";
import { syncLatestNavIntegrations, syncYahooMarketPrices } from "@/lib/db";
import { getPortfolioHistory } from "@/lib/history";

export async function GET() {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    await syncLatestNavIntegrations();
    await syncYahooMarketPrices();
    return NextResponse.json({ points: getPortfolioHistory(todayISO()) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve portfolio history.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
