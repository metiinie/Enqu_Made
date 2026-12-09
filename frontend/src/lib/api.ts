/**
 * Typed HTTP client for the Enku Made backend (/api/v1/*).
 *
 * Browser calls hit `/api/v1/*` on the same origin (Next.js rewrite to `API_INTERNAL_URL`),
 * and unsafe methods attach the `X-CSRF-Token` double-submit header matching `enku_csrf`.
 */

export type ApiFieldErrors = Record<string, string[] | string>;

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    fields?: ApiFieldErrors;
    details?: unknown;
    requestId?: string;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: ApiFieldErrors | undefined;
  readonly details: unknown;
  readonly requestId: string | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    fields?: ApiFieldErrors,
    requestId?: string
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.fields = fields;
    this.requestId = requestId;
  }
}

export function getFieldErrorMessage(
  fields: ApiFieldErrors | undefined,
  field: string
): string | undefined {
  const entry = fields?.[field];
  if (Array.isArray(entry)) {
    return entry[0];
  }
  return entry;
}

const CSRF_COOKIE_NAME = "enku_csrf";
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const DEFAULT_LOCAL_BACKEND_URL = "http://127.0.0.1:8000";
const DEFAULT_VERCEL_BACKEND_URL = "https://enqu-made.onrender.com";
let csrfInflight: Promise<string | null> | null = null;

export function normalizeApiOrigin(rawValue: string | undefined): string | null {
  const cleaned = (rawValue ?? "").trim();
  if (!cleaned) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(cleaned)
    ? cleaned
    : cleaned.startsWith("localhost") || cleaned.startsWith("127.0.0.1")
      ? `http://${cleaned}`
      : `https://${cleaned}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return withScheme.replace(/\/+$/, "").replace(/\/api(?:\/v1)?$/i, "");
  }
}

function isSelfFrontendOrigin(candidateOrigin: string): boolean {
  try {
    const candidateHost = new URL(candidateOrigin).hostname.toLowerCase();
    if (candidateHost.endsWith(".vercel.app")) {
      return true;
    }
    const appOrigin = normalizeApiOrigin(process.env.NEXT_PUBLIC_APP_URL);
    if (appOrigin && new URL(appOrigin).hostname.toLowerCase() === candidateHost) {
      return true;
    }
    const vercelHost = (process.env.VERCEL_URL ?? "").trim().toLowerCase();
    if (vercelHost && vercelHost === candidateHost) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function getApiBaseCandidates(): string[] {
  const isVercelRuntime = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
  const envOrigin =
    normalizeApiOrigin(process.env.API_INTERNAL_URL) ??
    normalizeApiOrigin(process.env.NEXT_PUBLIC_API_URL);

  const safeEnvOrigin =
    envOrigin && !(isVercelRuntime && isSelfFrontendOrigin(envOrigin)) ? envOrigin : null;

  const resolved =
    safeEnvOrigin ?? (isVercelRuntime ? DEFAULT_VERCEL_BACKEND_URL : DEFAULT_LOCAL_BACKEND_URL);

  const ipv4First = resolved.replace("://localhost:", "://127.0.0.1:");
  if (ipv4First !== resolved) {
    return [ipv4First, resolved];
  }
  if (resolved.includes("://127.0.0.1:")) {
    return [resolved, resolved.replace("://127.0.0.1:", "://localhost:")];
  }
  return [resolved];
}

export function getApiBaseUrl(): string {
  if (typeof window === "undefined") {
    return getApiBaseCandidates()[0] ?? "http://127.0.0.1:8000";
  }
  // Browser always calls `/api/v1/*` on the frontend origin (`AGENTS.md` §3).
  return "";
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const cookies = document.cookie ? document.cookie.split("; ") : [];
  const prefix = `${name}=`;
  for (const part of cookies) {
    if (part.startsWith(prefix)) {
      return decodeURIComponent(part.slice(prefix.length));
    }
  }
  return null;
}

export async function ensureCsrfToken(forceRefresh = false): Promise<string | null> {
  if (typeof window === "undefined") {
    return null;
  }
  if (!forceRefresh) {
    const existing = readCookie(CSRF_COOKIE_NAME);
    if (existing) {
      return existing;
    }
  }
  if (!csrfInflight) {
    const baseUrl = getApiBaseUrl().replace(/\/$/, "");
    csrfInflight = fetch(`${baseUrl}/api/v1/auth/csrf`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        const fromCookie = readCookie(CSRF_COOKIE_NAME);
        if (fromCookie && !forceRefresh) return fromCookie;
        if (!res.ok) return fromCookie;
        const json = (await res.json()) as { csrfToken?: string };
        return json.csrfToken ?? readCookie(CSRF_COOKIE_NAME);
      })
      .catch(() => null)
      .finally(() => {
        csrfInflight = null;
      });
  }
  return csrfInflight;
}

export function fallbackHttpErrorMessage(status: number): string {
  if (status >= 500) {
    return `Unable to reach the ENQU MADE API service (HTTP ${status}). Verify the backend server is running and try again.`;
  }
  return `Request failed with status ${status}`;
}

export function extractResponseError(
  rawText: string,
  status: number
): {
  code: string;
  message: string;
  details?: unknown;
  fields?: ApiFieldErrors;
  requestId?: string;
} {
  let parsed: (ApiErrorPayload & { detail?: unknown; message?: unknown }) | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as ApiErrorPayload & { detail?: unknown; message?: unknown };
    } catch {
      parsed = null;
    }
  }

  if (parsed?.error?.message) {
    return {
      code: parsed.error.code ?? "HTTP_ERROR",
      message: parsed.error.message,
      details: parsed.error.details,
      fields: parsed.error.fields,
      requestId: parsed.error.requestId,
    };
  }

  if (typeof parsed?.detail === "string" && parsed.detail.trim()) {
    return { code: "HTTP_ERROR", message: parsed.detail.trim() };
  }

  if (typeof parsed?.message === "string" && parsed.message.trim()) {
    return { code: "HTTP_ERROR", message: parsed.message.trim() };
  }

  const trimmed = rawText.trim();
  if (trimmed && !trimmed.startsWith("<") && trimmed.length <= 200) {
    return { code: "HTTP_ERROR", message: trimmed };
  }

  return { code: "HTTP_ERROR", message: fallbackHttpErrorMessage(status) };
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const baseUrl = getApiBaseUrl().replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const method = (init.method ?? "GET").toUpperCase();
  const isUnsafe = typeof window !== "undefined" && UNSAFE_METHODS.has(method);

  async function executeAttempt(forceCsrfRefresh: boolean): Promise<Response> {
    const csrfHeaders: Record<string, string> = {};
    if (isUnsafe) {
      const token = await ensureCsrfToken(forceCsrfRefresh);
      if (token) {
        csrfHeaders["X-CSRF-Token"] = token;
      }
    }
    try {
      return await fetch(`${baseUrl}${normalizedPath}`, {
        ...init,
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...csrfHeaders,
          ...init.headers,
        },
      });
    } catch {
      throw new ApiError(
        503,
        "BACKEND_UNREACHABLE",
        fallbackHttpErrorMessage(503)
      );
    }
  }

  let response = await executeAttempt(false);

  if (!response.ok) {
    const rawText = await response.text().catch(() => "");
    const parsedErr = extractResponseError(rawText, response.status);

    if (isUnsafe && response.status === 403 && parsedErr.code === "CSRF_FAILED") {
      response = await executeAttempt(true);
      if (!response.ok) {
        const retryText = await response.text().catch(() => "");
        const retryErr = extractResponseError(retryText, response.status);
        throw new ApiError(
          response.status,
          retryErr.code,
          retryErr.message,
          retryErr.details,
          retryErr.fields,
          retryErr.requestId
        );
      }
    } else {
      throw new ApiError(
        response.status,
        parsedErr.code,
        parsedErr.message,
        parsedErr.details,
        parsedErr.fields,
        parsedErr.requestId
      );
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}
