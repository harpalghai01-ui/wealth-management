import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getLatestYahooPrice, InputError } from "@/lib/db";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await params;
  try {
    return NextResponse.json(getLatestYahooPrice(id));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve the latest Yahoo Finance price.";
    return NextResponse.json({ error: message }, { status: error instanceof InputError ? 404 : 500 });
  }
}
