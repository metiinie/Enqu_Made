import { NextResponse, type NextRequest } from "next/server";

import { getApiBaseCandidates } from "@/lib/api";
import type { AuthUser } from "@/lib/auth-types";
import { evaluateRouteAccess } from "@/lib/route-access";

const SESSION_COOKIE_NAME = "enku_session";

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
  let authRejected = false;
  let upstreamUnavailable = false;
  const candidates = getApiBaseCandidates();

  for (let attempt = 0; attempt <= 1; attempt++) {
    let shouldRetry = false;
    for (const base of candidates) {
      try {
        const res = await fetch(`${base.replace(/\/$/, "")}/api/v1/auth/me`, {
          method: "GET",
          headers: {
            Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}`,
          },
          cache: "no-store",
        });
        if (res.ok) {
          user = (await res.json()) as AuthUser;
          authRejected = false;
          upstreamUnavailable = false;
          break;
        }
        if (res.status === 401 || res.status === 403) {
          authRejected = true;
          upstreamUnavailable = false;
          break;
        }
        if (res.status === 502 || res.status === 503 || res.status === 504) {
          upstreamUnavailable = true;
          shouldRetry = attempt === 0;
          break;
        }
        upstreamUnavailable = res.status >= 500;
        break;
      } catch {
        upstreamUnavailable = true;
        shouldRetry = attempt === 0;
      }
    }

    if (user || authRejected || !shouldRetry) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 450));
  }

  // Never destroy a valid session cookie during transient upstream 5xx / cold starts;
  // allow the SSR route to retry via `serverApiFetch` or show a recoverable retry screen.
  if (!user && upstreamUnavailable && !authRejected) {
    return NextResponse.next();
  }

  const decision = evaluateRouteAccess(pathname, user);
  if (!decision.allowed) {
    const targetRedirect = !user
      ? `/login?next=${encodeURIComponent(fullTarget)}`
      : decision.redirectTo;
    const response = NextResponse.redirect(new URL(targetRedirect, request.url));
    if (!user && authRejected) {
      response.cookies.delete(SESSION_COOKIE_NAME);
    }
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/account/:path*", "/checkout/:path*", "/seller/:path*", "/admin/:path*"],
};
