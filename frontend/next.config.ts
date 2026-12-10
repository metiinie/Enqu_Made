import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = dirname(fileURLToPath(import.meta.url));
const isVercelEnv = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
const rawCandidate =
  process.env.API_INTERNAL_URL?.trim() ||
  process.env.NEXT_PUBLIC_API_URL?.trim() ||
  (isVercelEnv ? "https://enqu-made.onrender.com" : "http://127.0.0.1:8000");
const withScheme = /^https?:\/\//i.test(rawCandidate)
  ? rawCandidate
  : rawCandidate.startsWith("localhost") || rawCandidate.startsWith("127.0.0.1")
    ? `http://${rawCandidate}`
    : `https://${rawCandidate}`;
let normalizedOrigin = withScheme.replace(/\/+$/, "").replace(/\/api(?:\/v1)?$/i, "");
try {
  const parsed = new URL(withScheme);
  normalizedOrigin =
    isVercelEnv && parsed.hostname.toLowerCase().endsWith(".vercel.app")
      ? "https://enqu-made.onrender.com"
      : parsed.origin;
} catch {
  // keep fallback normalizedOrigin
}
const apiInternalOrigin = normalizedOrigin.replace("://localhost:", "://127.0.0.1:");

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  outputFileTracingRoot: projectRoot,
  experimental: {
    optimizePackageImports: ["lucide-react"],
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  images: {
    unoptimized: false,
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com", pathname: "/**" },
      { protocol: "https", hostname: "*.onrender.com", pathname: "/api/v1/uploads/**" },
      { protocol: "http", hostname: "127.0.0.1", port: "8000", pathname: "/api/v1/uploads/**" },
      { protocol: "http", hostname: "localhost", port: "8000", pathname: "/api/v1/uploads/**" },
    ],
  },
  async redirects() {
    return [
      {
        source: "/",
        destination: "/shop",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiInternalOrigin}/api/v1/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
    ];
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve = config.resolve ?? {};
      config.resolve.alias = {
        ...(config.resolve.alias ?? {}),
        process: join(projectRoot, "node_modules/next/dist/compiled/process/browser.js"),
      };
    }
    return config;
  },
};

export default nextConfig;
