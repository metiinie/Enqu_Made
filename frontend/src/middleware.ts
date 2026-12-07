import { NextResponse, type NextRequest } from "next/server";

import type { AuthUser } from "@/lib/auth-types";
import { evaluateRouteAccess } from "@/lib/route-access";

const SESSION_COOKIE_NAME = "enku_session";

function getInternalApiCandidates(): string[] {
  const raw = (
    process.env.API_INTERNAL_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://127.0.0.1:8000"
  ).replace(/\/$/, "");

  const ipv4First = raw.replace("://localhost:", "://127.0.0.1:");
  if (ipv4First !== raw) {
    return [ipv4First, raw];
  }
  return [ipv4First];
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const fullTarget = search ? `${pathname}${search}` : pathname;
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (!sessionCookie) {
    const decision = evaluateRouteAccess(pathname, null);
    if (!decision.allowed) {
      const redirectUrl = `/login?next=${encodeURIComponent(fullTarget)}`;
      return NextResponse.redirect(new URL(redirectUrl, request.url));
    }
    return NextResponse.next();
  }

  let user: AuthUser | null = null;
  let networkError = false;

  for (const base of getInternalApiCandidates()) {
    try {
      const res = await fetch(`${base}/api/v1/auth/me`, {
        method: "GET",
        headers: {
          Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}`,
        },
        cache: "no-store",
      });
      networkError = false;
      if (res.ok) {
        user = (await res.json()) as AuthUser;
      }
      break;
    } catch {
      networkError = true;
    }
  }

  const decision = evaluateRouteAccess(pathname, user);
  if (!decision.allowed) {
    const targetRedirect = !user
      ? `/login?next=${encodeURIComponent(fullTarget)}`
      : decision.redirectTo;
    const response = NextResponse.redirect(new URL(targetRedirect, request.url));
    if (!user && !networkError) {
      response.cookies.delete(SESSION_COOKIE_NAME);
    }
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/account/:path*", "/checkout/:path*", "/seller/:path*", "/admin/:path*"],
};
