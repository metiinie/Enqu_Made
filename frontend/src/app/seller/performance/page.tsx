import { ServerLoadError } from "@/components/ui/server-load-error";
import { SellerPerformanceStudio } from "@/features/seller/seller-performance-studio";
import { SellerReviewsPanel } from "@/features/seller/seller-reviews-panel";
import type { PublicReviewItemDto, SellerPerformanceDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { serverApiFetch } from "@/lib/server-api";

export default async function SellerPerformancePage() {
  let perf: SellerPerformanceDto;
  let reviews: PublicReviewItemDto[];
  try {
    [perf, reviews] = await Promise.all([
      serverApiFetch<SellerPerformanceDto>("/api/v1/seller/performance"),
      serverApiFetch<PublicReviewItemDto[]>("/api/v1/seller/reviews"),
    ]);
  } catch (err) {
    return (
      <ServerLoadError
        surface="seller"
        message={err instanceof Error ? err.message : t("seller.errorFallback")}
      />
    );
  }

  return (
    <div className="space-y-6">
      <SellerPerformanceStudio perf={perf} />
      <SellerReviewsPanel initialReviews={reviews} />
    </div>
  );
}
