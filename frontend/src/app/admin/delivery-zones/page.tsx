import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { DeliveryZonesManager } from "@/features/admin/delivery-zones-manager";
import { t } from "@/lib/i18n";

export default function AdminDeliveryZonesPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("admin.shellTitle")}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.deliveryZonesTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.deliveryZonesSubtitle")}</p>
        </div>

        <Link
          href="/admin/settings"
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          <SlidersHorizontal className="mr-1.5 h-4 w-4" aria-hidden="true" />
          <span>{t("admin.navSettings")}</span>
        </Link>
      </div>

      <DeliveryZonesManager />
    </div>
  );
}
