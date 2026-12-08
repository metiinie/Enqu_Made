import type { MetadataRoute } from "next";

import { getApiBaseUrl } from "@/lib/api";
import type { PublicArtisanSummaryDto, PublicProductListDto } from "@/lib/auth-types";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const now = new Date();

  const staticPaths = [
    "/shop",
    "/discover",
    "/artisans",
    "/leaderboard",
    "/how-rankings-work",
    "/become-a-seller",
    "/about",
    "/help",
    "/policies/terms",
    "/policies/privacy",
    "/policies/returns",
    "/policies/delivery",
    "/policies/seller-terms",
    "/policies/review-rules",
  ];

  const entries: MetadataRoute.Sitemap = staticPaths.map((p) => ({
    url: `${appUrl}${p}`,
    lastModified: now,
  }));

  try {
    const apiBase = getApiBaseUrl().replace(/\/$/, "");
    const [productsRes, artisansRes] = await Promise.all([
      fetch(`${apiBase}/api/v1/products?limit=60`, { cache: "no-store" }),
      fetch(`${apiBase}/api/v1/artisans?limit=60`, { cache: "no-store" }),
    ]);

    if (productsRes.ok) {
      const products = (await productsRes.json()) as PublicProductListDto;
      for (const item of products.items) {
        entries.push({
          url: `${appUrl}/products/${item.slug}`,
          lastModified: item.publishedAt ? new Date(item.publishedAt) : now,
        });
      }
    }

    if (artisansRes.ok) {
      const artisans = (await artisansRes.json()) as PublicArtisanSummaryDto[];
      for (const artisan of artisans) {
        entries.push({
          url: `${appUrl}/artisans/${artisan.slug}`,
          lastModified: artisan.approvedAt ? new Date(artisan.approvedAt) : now,
        });
      }
    }
  } catch {
    // Graceful static fallback when API is offline during build
  }

  return entries;
}
