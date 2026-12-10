import { cache } from "react";
import { cookies } from "next/headers";

import {
  ApiError,
  extractResponseError,
  fallbackHttpErrorMessage,
  getApiBaseCandidates,
} from "@/lib/api";
import type { AuthUser } from "@/lib/auth-types";

const SESSION_COOKIE_NAME = "enku_session";
const preferredBaseBySignature = new Map<string, string>();

function getOrderedCandidates(): { candidates: string[]; signature: string } {
  const baseList = getApiBaseCandidates();
  const signature = baseList.join("|");
  const preferred = preferredBaseBySignature.get(signature);
  if (!preferred || baseList.length <= 1 || baseList[0] === preferred) {
    return { candidates: baseList, signature };
  }
  return {
    candidates: [preferred, ...baseList.filter((c) => c !== preferred)],
    signature,
  };
}

async function fetchInternalWithFallback(
  path: string,
  init: RequestInit,
  retries = 0
): Promise<Response> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const { candidates, signature } = getOrderedCandidates();
    let lastStatusResponse: Response | null = null;
    for (const base of candidates) {
      const targetUrl = `${base.replace(/\/$/, "")}${normalizedPath}`;
      try {
        const res = await fetch(targetUrl, init);
        if (
          attempt < retries &&
          (res.status === 502 || res.status === 503 || res.status === 504)
        ) {
          lastStatusResponse = res;
          break;
        }
        if (candidates.length > 1) {
          preferredBaseBySignature.set(signature, base);
        }
        return res;
      } catch {
        if (preferredBaseBySignature.get(signature) === base) {
          preferredBaseBySignature.delete(signature);
        }
        // Try next loopback candidate or retry
      }
    }

    if (attempt < retries) {
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 700 : 1200));
      continue;
    }

    if (lastStatusResponse) {
      return lastStatusResponse;
    }
  }

  throw new ApiError(503, "BACKEND_UNREACHABLE", fallbackHttpErrorMessage(503));
}

async function parseOrThrow<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const rawText = await response.text().catch(() => "");
    const parsed = extractResponseError(rawText, response.status);
    throw new ApiError(response.status, parsed.code, parsed.message, parsed.details);
  }
  return (await response.json()) as T;
}

/**
 * Cookie-free public SSR fetch. Pass `0` for `no-store` (live catalogue/detail reads)
 * or a positive TTL with the `public-catalogue` tag for cacheable metadata.
 */
export async function publicApiFetch<T>(path: string, revalidateSeconds = 20): Promise<T> {
  const fetchOptions: RequestInit & { next?: { revalidate?: number; tags?: string[] } } = {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
    ...(revalidateSeconds <= 0
      ? { cache: "no-store" as const }
      : { next: { revalidate: revalidateSeconds, tags: ["public-catalogue"] } }),
  };

  const response = await fetchInternalWithFallback(path, fetchOptions, 2);
  return parseOrThrow<T>(response);
}

/**
 * Authenticated SSR fetch forwarding request cookies (`no-store`).
 */
export async function serverApiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.toString();
  const method = (init.method ?? "GET").toUpperCase();
  const retries = method === "GET" || method === "HEAD" ? 2 : 0;

  const response = await fetchInternalWithFallback(
    path,
    {
      ...init,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        ...init.headers,
      },
    },
    retries
  );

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
