// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

import RootPage from "@/app/page";
import { POST as proxyPost } from "@/app/api/v1/[...path]/route";
import { ApiError, apiFetch } from "@/lib/api";

const SRC_ROOT = resolve(__dirname, "../../src");

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  delete process.env.API_INTERNAL_URL;
});

describe("ENQU MADE branding, root redirect to /shop, and auth proxy fixes", () => {
  it("redirects / directly to /shop", () => {
    expect(() => RootPage()).toThrow("NEXT_REDIRECT:/shop");
    expect(redirectMock).toHaveBeenCalledWith("/shop");
  });

  it("uses the updated ENQU MADE brand name and logo across header and public assets", () => {
    const headerSrc = readFileSync(resolve(SRC_ROOT, "components/layout/site-header.tsx"), "utf8");
    const logoSrc = readFileSync(resolve(SRC_ROOT, "components/brand/enqu-logo.tsx"), "utf8");
    expect(headerSrc).toContain("<EnquLogo");
    expect(headerSrc).toContain('href="/shop"');
    expect(logoSrc).toContain("/images/enqu-made-logo.jpg");
  });

  it("strips conflicting edge/proxy headers and forwards Set-Cookie headers cleanly in /api/v1 proxy", async () => {
    process.env.API_INTERNAL_URL = "https://enku-made-api.onrender.com/";

    const upstreamHeaders = new Headers({ "Content-Type": "application/json" });
    upstreamHeaders.append("Set-Cookie", "enku_session=sess123; Path=/; HttpOnly; SameSite=lax");
    upstreamHeaders.append("Set-Cookie", "enku_csrf=csrf123; Path=/; SameSite=lax");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "u-1", role: "CUSTOMER" }), {
        status: 200,
        headers: upstreamHeaders,
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("https://enqu-made.vercel.app/api/v1/auth/login", {
      method: "POST",
      headers: {
        host: "enqu-made.vercel.app",
        origin: "https://enqu-made.vercel.app",
        cookie: "enku_csrf=csrf123",
        "x-csrf-token": "csrf123",
        "content-type": "application/json",
        "content-length": "999",
        "x-forwarded-host": "enqu-made.vercel.app",
        "x-vercel-id": "iad1::12345",
        "cf-ray": "abc123",
      },
      body: JSON.stringify({ email: "buyer@example.com", password: "StrongPassword!1" }),
    });

    const res = await proxyPost(req, { params: Promise.resolve({ path: ["auth", "login"] }) });
    expect(res.status).toBe(200);

    const [targetUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(targetUrl).toBe("https://enku-made-api.onrender.com/api/v1/auth/login");

    const forwarded = init.headers as Headers;
    expect(forwarded.get("host")).toBeNull();
    expect(forwarded.get("content-length")).toBeNull();
    expect(forwarded.get("x-forwarded-host")).toBeNull();
    expect(forwarded.get("x-vercel-id")).toBeNull();
    expect(forwarded.get("cf-ray")).toBeNull();
    expect(forwarded.get("origin")).toBe("https://enqu-made.vercel.app");
    expect(forwarded.get("cookie")).toBe("enku_csrf=csrf123");
    expect(forwarded.get("x-csrf-token")).toBe("csrf123");

    const setCookies = res.headers.getSetCookie();
    expect(setCookies).toHaveLength(2);
    expect(setCookies[0]).toContain("enku_session=sess123");
    expect(setCookies[1]).toContain("enku_csrf=csrf123");
  });

  it("extracts detail or plain-text messages from 400 responses instead of hiding them", async () => {
    document.cookie = "enku_csrf=test-csrf-token-123";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ detail: "Malformed JSON body" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response("Invalid HTTP request received.", {
            status: 400,
            headers: { "Content-Type": "text/plain" },
          })
        )
    );

    await expect(
      apiFetch("/api/v1/auth/login", { method: "POST", body: "{}" })
    ).rejects.toMatchObject<Partial<ApiError>>({
      status: 400,
      message: "Malformed JSON body",
    });

    await expect(
      apiFetch("/api/v1/auth/register", { method: "POST", body: "{}" })
    ).rejects.toMatchObject<Partial<ApiError>>({
      status: 400,
      message: "Invalid HTTP request received.",
    });
  });
});
