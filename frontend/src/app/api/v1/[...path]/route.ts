import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import { fallbackHttpErrorMessage, getApiBaseCandidates } from "@/lib/api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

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
  const maxAttempts = !hasBody ? 2 : 1;
  const candidates = getApiBaseCandidates();

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let transientGatewayResponse: Response | null = null;
    for (const base of candidates) {
      const targetUrl = `${base.replace(/\/$/, "")}/api/v1/${joinedPath}${search}`;
      try {
        const res = await fetch(targetUrl, {
          method,
          headers: forwardHeaders,
          body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
          redirect: "manual",
          cache: "no-store",
        });
        if (
          attempt + 1 < maxAttempts &&
          (res.status === 502 || res.status === 503 || res.status === 504)
        ) {
          transientGatewayResponse = res;
          break;
        }
        upstream = res;
        break;
      } catch {
        upstream = null;
      }
    }

    if (upstream) {
      break;
    }
    if (attempt + 1 < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      continue;
    }
    if (transientGatewayResponse) {
      upstream = transientGatewayResponse;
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
  if (
    hasBody &&
    upstream.ok &&
    (path[0] === "seller" ||
      path[0] === "admin" ||
      path[0] === "sellers" ||
      path[0] === "reviews" ||
      path[0] === "checkout")
  ) {
    try {
      revalidateTag("public-catalogue");
      revalidatePath("/shop");
      revalidatePath("/discover");
      revalidatePath("/artisans");
      revalidatePath("/artisans/[slug]", "page");
      revalidatePath("/products/[slug]", "page");
      revalidatePath("/leaderboard");
      revalidatePath("/become-a-seller");
      revalidatePath("/policies/[slug]", "page");
    } catch {
      // Ignore outside Next.js server request context (e.g. unit tests)
    }
  }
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
