"use client";

import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";

export function OfflineRetryButton() {
  return (
    <Button
      type="button"
      onClick={() => window.location.reload()}
      className="rounded-full px-6"
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      <span>{t("pwa.offlineRetry")}</span>
    </Button>
  );
}
