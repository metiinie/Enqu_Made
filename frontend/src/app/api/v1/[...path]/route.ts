import { NextResponse, type NextRequest } from "next/server";

import { fallbackHttpErrorMessage } from "@/lib/api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STRIPPED_REQUEST_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "keep-alive",
  "upgrade",
  "expect",
  "te",
  "trailer",
  "proxy-connection",
  "proxy-authorization",
  "proxy-authenticate",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
  "forwarded",
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "transfer-encoding",
  "set-cookie",
]);

function getUpstreamBaseCandidates(): string[] {
  const raw = (
    process.env.API_INTERNAL_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://127.0.0.1:8000"
  )
    .trim()
    .replace(/\/+$/, "");

  const ipv4First = raw.replace("://localhost:", "://127.0.0.1:");
  if (ipv4First !== raw) {
    return [ipv4First, raw];
  }
  if (raw.includes("://127.0.0.1:")) {
    return [raw, raw.replace("://127.0.0.1:", "://localhost:")];
  }
  return [raw];
}

function buildForwardHeaders(request: NextRequest): Headers {
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      STRIPPED_REQUEST_HEADERS.has(lower) ||
      lower.startsWith("cf-") ||
      lower.startsWith("x-vercel-")
    ) {
      return;
    }
    headers.set(key, value);
  });
  return headers;
}

function copyResponseHeaders(upstream: Response): Headers {
  const out = new Headers();
  upstream.headers.forEach((value, key) => {
    if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
      out.set(key, value);
    }
  });

  const maybeGetSetCookie = (
    upstream.headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
  if (typeof maybeGetSetCookie === "function") {
    for (const cookie of maybeGetSetCookie.call(upstream.headers)) {
      out.append("set-cookie", cookie);
    }
  } else {
    const singleCookie = upstream.headers.get("set-cookie");
    if (singleCookie) {
      out.append("set-cookie", singleCookie);
    }
  }
  return out;
}

async function handleProxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const joinedPath = path.map((segment) => encodeURIComponent(segment)).join("/");
  const search = request.nextUrl.search;
  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;
  const forwardHeaders = buildForwardHeaders(request);

  let upstream: Response | null = null;
  for (const base of getUpstreamBaseCandidates()) {
    const targetUrl = `${base}/api/v1/${joinedPath}${search}`;
    try {
      upstream = await fetch(targetUrl, {
        method,
        headers: forwardHeaders,
        body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
        redirect: "manual",
        cache: "no-store",
      });
      break;
    } catch {
      upstream = null;
    }
  }

  if (!upstream) {
    return NextResponse.json(
      {
        error: {
          code: "BACKEND_UNREACHABLE",
          message: fallbackHttpErrorMessage(503),
          details: null,
        },
      },
      { status: 503 }
    );
  }

  const responseHeaders = copyResponseHeaders(upstream);
  if (upstream.status === 204 || upstream.status === 304 || method === "HEAD") {
    return new NextResponse(null, { status: upstream.status, headers: responseHeaders });
  }

  const responseBody = await upstream.arrayBuffer();
  return new NextResponse(responseBody, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
export const OPTIONS = handleProxy;
export const HEAD = handleProxy;
