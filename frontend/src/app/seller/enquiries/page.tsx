import { SellerEnquiriesManager } from "@/features/seller/seller-enquiries-manager";
import type { SellerEnquiryDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { serverApiFetch } from "@/lib/server-api";

export default async function SellerEnquiriesPage() {
  const enquiries = await serverApiFetch<SellerEnquiryDto[]>("/api/v1/seller/enquiries");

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
