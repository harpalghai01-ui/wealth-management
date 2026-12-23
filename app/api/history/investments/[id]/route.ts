import { NextResponse, type NextRequest } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getInvestmentHistory } from "@/lib/history";
import { syncLatestNavIntegrations, syncYahooMarketPrices } from "@/lib/db";
import { todayISO } from "@/lib/calc";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const { id } = await params;
    await syncLatestNavIntegrations();
    await syncYahooMarketPrices();
    return NextResponse.json({ points: getInvestmentHistory(id, todayISO()) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve investment history.";
    return NextResponse.json({ error: message }, { status: message.includes("not found") ? 404 : 500 });
  }
}
