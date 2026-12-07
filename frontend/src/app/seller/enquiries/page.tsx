import { ServerLoadError } from "@/components/ui/server-load-error";
import { SellerEnquiriesManager } from "@/features/seller/seller-enquiries-manager";
import type { SellerEnquiryDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { serverApiFetch } from "@/lib/server-api";

export default async function SellerEnquiriesPage() {
  let enquiries: SellerEnquiryDto[];
  try {
    enquiries = await serverApiFetch<SellerEnquiryDto[]>("/api/v1/seller/enquiries");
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
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
          {t("seller.enquiriesTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--seller-muted-text)]">
          {t("seller.enquiriesSubtitle")}
        </p>
      </div>
      <SellerEnquiriesManager initialItems={enquiries} />
    </div>
  );
}
