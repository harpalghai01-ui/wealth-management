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
    const login = new URL("/auth", request.url);
    login.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
