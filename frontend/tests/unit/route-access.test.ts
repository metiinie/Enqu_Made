import { describe, expect, it } from "vitest";

import { defaultHomeForRole, evaluateRouteAccess, sanitizeNextPath } from "@/lib/route-access";

describe("route access guards", () => {
  it("redirects guests to /login with next parameter", () => {
    expect(evaluateRouteAccess("/account", null)).toEqual({
      allowed: false,
      redirectTo: "/login?next=%2Faccount",
    });
    expect(evaluateRouteAccess("/admin/settings", null)).toEqual({
      allowed: false,
      redirectTo: "/login?next=%2Fadmin%2Fsettings",
    });
  });

  it("blocks sellers and customers from reaching /admin", () => {
    expect(evaluateRouteAccess("/admin", { role: "SELLER" })).toEqual({
      allowed: false,
      redirectTo: "/account?forbidden=admin",
    });
    expect(evaluateRouteAccess("/admin/categories", { role: "SELLER" })).toEqual({
      allowed: false,
      redirectTo: "/account?forbidden=admin",
    });
    expect(evaluateRouteAccess("/admin", { role: "CUSTOMER" })).toEqual({
      allowed: false,
      redirectTo: "/account?forbidden=admin",
    });
  });

  it("allows each role into its permitted areas", () => {
    expect(evaluateRouteAccess("/admin/settings", { role: "ADMIN" })).toEqual({ allowed: true });
    expect(evaluateRouteAccess("/seller", { role: "SELLER" })).toEqual({ allowed: true });
    expect(evaluateRouteAccess("/account", { role: "CUSTOMER" })).toEqual({ allowed: true });
    expect(evaluateRouteAccess("/account", { role: "SELLER" })).toEqual({ allowed: true });
  });

  it("keeps admin users isolated from customer account and checkout routes", () => {
    expect(evaluateRouteAccess("/account", { role: "ADMIN" })).toEqual({
      allowed: false,
      redirectTo: "/admin",
    });
    expect(evaluateRouteAccess("/account/orders", { role: "ADMIN" })).toEqual({
      allowed: false,
      redirectTo: "/admin",
    });
    expect(evaluateRouteAccess("/checkout", { role: "ADMIN" })).toEqual({
      allowed: false,
      redirectTo: "/admin",
    });
  });

  it("blocks open-redirect URLs in sanitizeNextPath", () => {
    expect(sanitizeNextPath("/account/orders", "/account")).toBe("/account/orders");
    expect(sanitizeNextPath("https://evil.example", "/account")).toBe("/account");
    expect(sanitizeNextPath("//evil.example", "/account")).toBe("/account");
  });

  it("maps roles to default landing routes", () => {
    expect(defaultHomeForRole("ADMIN")).toBe("/admin");
    expect(defaultHomeForRole("SELLER")).toBe("/seller");
    expect(defaultHomeForRole("CUSTOMER")).toBe("/account");
  });
});
