import { cache } from "react";
import { cookies } from "next/headers";

import {
  ApiError,
  type ApiErrorPayload,
  fallbackHttpErrorMessage,
  getApiBaseUrl,
} from "@/lib/api";
import type { AuthUser } from "@/lib/auth-types";

const SESSION_COOKIE_NAME = "enku_session";

async function fetchInternalWithFallback(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    try {
      if (url.includes("://127.0.0.1:")) {
        return await fetch(url.replace("://127.0.0.1:", "://localhost:"), init);
      }
      if (url.includes("://localhost:")) {
        return await fetch(url.replace("://localhost:", "://127.0.0.1:"), init);
      }
    } catch {
      throw new ApiError(
        503,
        "BACKEND_UNREACHABLE",
        fallbackHttpErrorMessage(503)
      );
    }
    throw new ApiError(
      503,
      "BACKEND_UNREACHABLE",
      fallbackHttpErrorMessage(503)
    );
  }
}

async function parseOrThrow<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      payload = null;
    }
    throw new ApiError(
      response.status,
      payload?.error?.code ?? "HTTP_ERROR",
      payload?.error?.message ?? fallbackHttpErrorMessage(response.status),
      payload?.error?.details
    );
  }
  return (await response.json()) as T;
}

/**
 * Cookie-free public SSR fetch utilizing Next.js Data Cache (`revalidate`) and
 * per-render memoization so public pages switch tabs instantaneously.
 */
export async function publicApiFetch<T>(path: string, revalidateSeconds = 20): Promise<T> {
  const baseUrl = getApiBaseUrl().replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const response = await fetchInternalWithFallback(`${baseUrl}${normalizedPath}`, {
    method: "GET",
    next: { revalidate: revalidateSeconds },
    headers: {
      "Content-Type": "application/json",
    },
  });
  return parseOrThrow<T>(response);
}

/**
 * Authenticated SSR fetch forwarding request cookies (`no-store`).
 */
export async function serverApiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.toString();
  const baseUrl = getApiBaseUrl().replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  const response = await fetchInternalWithFallback(`${baseUrl}${normalizedPath}`, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      ...init.headers,
    },
  });

  return parseOrThrow<T>(response);
}

/**
 * Deduplicated per-request session lookup; returns `null` in 0 ms without any
 * network call when the visitor has no `enku_session` cookie.
 */
export const getServerSessionUser = cache(async (): Promise<AuthUser | null> => {
  const cookieStore = await cookies();
  if (!cookieStore.get(SESSION_COOKIE_NAME)?.value) {
    return null;
  }
  try {
    return await serverApiFetch<AuthUser>("/api/v1/auth/me");
  } catch {
    return null;
  }
});
