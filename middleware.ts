import { NextResponse, type NextRequest } from "next/server";

const sessionCookie = "portfolio_session";

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-app-pathname", pathname);
  requestHeaders.set("x-app-protocol", request.nextUrl.protocol.replace(":", ""));

  if (pathname.startsWith("/api/") || pathname === "/auth" || request.cookies.has(sessionCookie)) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }
  if (!request.cookies.has(sessionCookie)) {
    const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
      || request.headers.get("host");
    const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
      || request.nextUrl.protocol.replace(/:$/, "");
    if (!host) throw new Error("Cannot redirect unauthenticated request without a host header.");
    if (protocol !== "http" && protocol !== "https") {
      throw new Error(`Cannot redirect using unsupported protocol: ${protocol}`);
    }

    const loginUrl = new URL("/auth", `${protocol}://${host}`);
    loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
