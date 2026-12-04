import type { Metadata } from "next";

import { ContentPagesManager } from "@/features/admin/content-pages-manager";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: `${t("admin.contentTitle")} — ${t("admin.shellTitle")}`,
};

export default function AdminContentPages() {
  return <ContentPagesManager />;
}
