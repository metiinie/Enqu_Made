import type { UserRole } from "@/lib/auth-types";

export type AccessDecision = { allowed: true } | { allowed: false; redirectTo: string };

export function sanitizeNextPath(rawNext: string | null | undefined, fallback: string): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return fallback;
  }
  return rawNext;
}

export function defaultHomeForRole(role: UserRole): string {
  if (role === "ADMIN") return "/admin";
  if (role === "SELLER") return "/seller";
  return "/account";
}

export function evaluateRouteAccess(
  pathname: string,
  user: { role: UserRole } | null
): AccessDecision {
  const isAccount = pathname === "/account" || pathname.startsWith("/account/");
  const isCheckout = pathname === "/checkout" || pathname.startsWith("/checkout/");
  const isSeller = pathname === "/seller" || pathname.startsWith("/seller/");
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");

  if (!isAccount && !isCheckout && !isSeller && !isAdmin) {
    return { allowed: true };
  }

  if (!user) {
    return {
      allowed: false,
      redirectTo: `/login?next=${encodeURIComponent(pathname)}`,
    };
  }

  if (isAdmin && user.role !== "ADMIN") {
    return {
      allowed: false,
      redirectTo: "/account?forbidden=admin",
    };
  }

  if ((isAccount || isCheckout) && user.role === "ADMIN") {
    return {
      allowed: false,
      redirectTo: "/admin",
    };
  }

  if (isSeller && user.role !== "SELLER") {
    return {
      allowed: false,
      redirectTo: user.role === "ADMIN" ? "/admin" : "/account?forbidden=seller",
    };
  }

  return { allowed: true };
}
