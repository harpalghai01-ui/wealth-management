import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { InputError, testYahooTicker } from "@/lib/db";

export async function POST(request: Request) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let payload: { ticker?: unknown };
  try {
    payload = (await request.json()) as { ticker?: unknown };
  } catch {
    return NextResponse.json({ error: "Send a JSON body containing a ticker." }, { status: 400 });
  }
  try {
    const result = await testYahooTicker(String(payload.ticker ?? ""));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Yahoo Finance test failed.";
    return NextResponse.json({ error: message }, { status: error instanceof InputError ? 400 : 502 });
  }
}
