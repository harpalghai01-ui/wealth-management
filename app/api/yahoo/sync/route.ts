import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { syncYahooMarketPrices } from "@/lib/db";

export async function POST() {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const result = await syncYahooMarketPrices(true);
  return NextResponse.json({ ok: result.errors.length === 0, ...result }, { status: result.errors.length ? 207 : 200 });
}
