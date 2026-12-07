import { SellerPerformanceStudio } from "@/features/seller/seller-performance-studio";
import { SellerReviewsPanel } from "@/features/seller/seller-reviews-panel";
import type { PublicReviewItemDto, SellerPerformanceDto } from "@/lib/auth-types";
import { serverApiFetch } from "@/lib/server-api";

export default async function SellerPerformancePage() {
  const [perf, reviews] = await Promise.all([
    serverApiFetch<SellerPerformanceDto>("/api/v1/seller/performance"),
    serverApiFetch<PublicReviewItemDto[]>("/api/v1/seller/reviews"),
  ]);

  return (
    <div className="space-y-6">
      <SellerPerformanceStudio perf={perf} />
      <SellerReviewsPanel initialReviews={reviews} />
    </div>
  );
}
