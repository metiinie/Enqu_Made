"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FileText,
  History,
  MessageSquare,
  PackageCheck,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Tags,
  Truck,
  Users,
  Wallet,
} from "lucide-react";

import { Badge, Meter } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import type {
  AdminAnomalyReportDto,
  AdminOverview,
  AdminProductDto,
  AdminReportsDto,
  AdminSellerDto,
  RefundDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

function statusToneVar(status: string): string {
  switch (status.toUpperCase()) {
    case "COMPLETED":
    case "DELIVERED":
      return "var(--green)";
    case "PAID":
    case "PROCESSING":
      return "var(--forest)";
    case "PENDING_PAYMENT":
    case "AWAITING_CONFIRMATION":
      return "var(--gold)";
    case "CANCELLED":
    case "FAILED":
    case "REFUNDED":
      return "var(--danger)";
    case "EXPIRED":
      return "var(--clay)";
    default:
      return "var(--muted)";
  }
}

function statusMeterTone(status: string): "success" | "accent" | "warning" | "danger" | "ink" {
  switch (status.toUpperCase()) {
    case "COMPLETED":
    case "DELIVERED":
      return "success";
    case "PAID":
    case "PROCESSING":
      return "accent";
    case "PENDING_PAYMENT":
    case "AWAITING_CONFIRMATION":
      return "warning";
    case "CANCELLED":
    case "FAILED":
    case "REFUNDED":
      return "danger";
    default:
      return "ink";
  }
}

function statusBadgeTone(status: string): "success" | "accent" | "warning" | "danger" | "neutral" {
  switch (status.toUpperCase()) {
    case "COMPLETED":
    case "DELIVERED":
      return "success";
    case "PAID":
    case "PROCESSING":
      return "accent";
    case "PENDING_PAYMENT":
    case "AWAITING_CONFIRMATION":
      return "warning";
    case "CANCELLED":
    case "FAILED":
    case "REFUNDED":
      return "danger";
    default:
      return "neutral";
  }
}

export function AdminOperationalQueues({
  overview,
  pendingSellers,
  pendingProducts,
  pendingProductsTotal,
  openRefunds,
}: {
  overview: AdminOverview;
  pendingSellers: AdminSellerDto[];
  pendingProducts: AdminProductDto[];
  pendingProductsTotal: number;
  openRefunds: RefundDto[];
}) {
  const pendingSellersCount = overview.pendingSellersCount ?? pendingSellers.length;
  const openRefundsCount =
    (overview.pendingRefundsCount ?? 0) + (overview.pendingManualRefundsCount ?? 0) ||
    openRefunds.length;
  const staleShipmentsCount = overview.staleUnacceptedShipmentsCount ?? 0;
  const unconfirmedCount = overview.unconfirmedSettingsCount ?? 0;
  const totalAttention =
    pendingSellersCount + pendingProductsTotal + openRefundsCount + staleShipmentsCount;

  return (
    <section
      aria-labelledby="admin-ops-queues-heading"
      className="enku-admin-window enku-stage enku-admin-stage"
    >
      <div className="enku-admin-window__chrome">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
          <h2
            id="admin-ops-queues-heading"
            className="font-display text-base font-semibold text-[var(--forest)]"
          >
            {t("admin.opsQueuesHeading")}
          </h2>
        </div>
        <Badge tone={totalAttention > 0 ? "warning" : "success"}>
          {totalAttention > 0 ? `${totalAttention} needing review` : "All queues clear"}
        </Badge>
      </div>

      <div className="enku-admin-bento rounded-none border-0 md:grid-cols-2 xl:grid-cols-4">
        {/* 1. Pending Seller Applications */}
        <div className="enku-admin-bento__cell flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                <Store className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
                Seller Applications
              </span>
              <Badge tone={pendingSellersCount > 0 ? "warning" : "success"}>
                {pendingSellersCount} pending
              </Badge>
            </div>

            {pendingSellers.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No pending artisan applications.</p>
            ) : (
              <ul className="space-y-2">
                {pendingSellers.slice(0, 3).map((seller) => (
                  <li
                    key={seller.id}
                    className="rounded-xl border border-[var(--sand-dark)]/70 bg-[var(--offwhite)]/75 px-3 py-2 text-xs"
                  >
                    <p className="truncate font-semibold text-[var(--charcoal)]">
                      {seller.shopName}
                    </p>
                    <p className="truncate text-[11px] text-[var(--muted)]">
                      {seller.applicantName} · {seller.city}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Link
            href="/admin/sellers?status=PENDING"
            className="inline-flex min-h-10 items-center justify-between rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] px-3 text-xs font-semibold text-[var(--forest)] hover:bg-[var(--sand)]"
          >
            <span>Review seller queue</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* 2. Pending Product Listings */}
        <div className="enku-admin-bento__cell flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                <ShoppingBag className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
                Product Moderation
              </span>
              <Badge tone={pendingProductsTotal > 0 ? "warning" : "success"}>
                {pendingProductsTotal} pending
              </Badge>
            </div>

            {pendingProducts.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No handmade listings awaiting review.</p>
            ) : (
              <ul className="space-y-2">
                {pendingProducts.slice(0, 3).map((prod) => (
                  <li
                    key={prod.id}
                    className="rounded-xl border border-[var(--sand-dark)]/70 bg-[var(--offwhite)]/75 px-3 py-2 text-xs"
                  >
                    <p className="truncate font-semibold text-[var(--charcoal)]">{prod.title}</p>
                    <p className="truncate text-[11px] text-[var(--muted)]">
                      {prod.sellerShopName} · {etb(prod.listingPriceMinor ?? prod.priceMinor)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Link
            href="/admin/products"
            className="inline-flex min-h-10 items-center justify-between rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] px-3 text-xs font-semibold text-[var(--forest)] hover:bg-[var(--sand)]"
          >
            <span>Moderate listings</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* 3. Open Refund & Dispute Requests */}
        <div className="enku-admin-bento__cell flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                <RotateCcw className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
                Refunds &amp; Manual Settlements
              </span>
              <Badge tone={openRefundsCount > 0 ? "warning" : "success"}>
                {openRefundsCount} open
              </Badge>
            </div>

            {openRefunds.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No open refund requests right now.</p>
            ) : (
              <ul className="space-y-2">
                {openRefunds.slice(0, 3).map((rf) => (
                  <li
                    key={rf.id}
                    className="rounded-xl border border-[var(--sand-dark)]/70 bg-[var(--offwhite)]/75 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[var(--charcoal)]">
                        {rf.orderNumber}
                      </span>
                      <span className="font-bold text-[var(--forest)] tabular-nums">
                        {etb(rf.amountMinor)}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-[var(--muted)]">
                      {rf.status} · {rf.itemTitle ?? rf.reason}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Link
            href="/admin/refunds"
            className="inline-flex min-h-10 items-center justify-between rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] px-3 text-xs font-semibold text-[var(--forest)] hover:bg-[var(--sand)]"
          >
            <span>Open refund desk</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* 4. SLA & Governance Watch */}
        <div className="enku-admin-bento__cell enku-admin-bento__cell--tint flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                <PackageCheck className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
                Fulfilment SLA &amp; Rules
              </span>
              <Badge tone={staleShipmentsCount > 0 ? "warning" : "success"}>
                {staleShipmentsCount > 0 ? `${staleShipmentsCount} stale` : "On schedule"}
              </Badge>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-[var(--sand-dark)]/70 bg-white px-3 py-2">
                <span className="text-[var(--muted)]">Unaccepted SLA breaches</span>
                <span className="font-bold text-[var(--charcoal)] tabular-nums">
                  {staleShipmentsCount}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--sand-dark)]/70 bg-white px-3 py-2">
                <span className="text-[var(--muted)]">[CONFIRM] settings</span>
                <span className="font-bold text-[var(--charcoal)] tabular-nums">
                  {unconfirmedCount}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/admin/orders"
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-white px-2.5 text-xs font-semibold text-[var(--forest)] hover:bg-[var(--sand)]"
            >
              Orders SLA
            </Link>
            <Link
              href="/admin/settings"
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-white px-2.5 text-xs font-semibold text-[var(--forest)] hover:bg-[var(--sand)]"
            >
              Settings
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function AdminFinancialLedgerWindow({
  overview,
  reports,
}: {
  overview: AdminOverview;
  reports: AdminReportsDto | null;
}) {
  const pendingSellers = overview.pendingSellersCount ?? 0;
  const openRefunds =
    (overview.pendingRefundsCount ?? 0) + (overview.pendingManualRefundsCount ?? 0);
  const staleShipments = overview.staleUnacceptedShipmentsCount ?? 0;

  const grossMinor = reports?.grossPaidMerchandiseMinor ?? 0;
  const netMinor = reports?.netDeliveredMerchandiseMinor ?? 0;
  const feesMinor = reports?.platformFeesEarnedMinor ?? 0;
  const payoutsMinor = reports?.payoutsPaidMinor ?? 0;
  const deliveryMinor = reports?.deliveryFeesCollectedMinor ?? 0;
  const refundsMinor = reports?.processedRefundsMinor ?? 0;

  const netRatio = grossMinor > 0 ? Math.min(1, Math.max(0, netMinor / grossMinor)) : 0;
  const payoutRatio = netMinor > 0 ? Math.min(1, Math.max(0, payoutsMinor / netMinor)) : 0;

  return (
    <section className="enku-admin-window enku-stage enku-admin-stage">
      <div className="enku-admin-window__chrome">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--charcoal)]">
            ENQU MADE · Server-Verified ETB Ledger
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{overview.totalUsers} users</Badge>
          <Badge tone="success">
            {overview.activeCategories}/{overview.totalCategories} categories
          </Badge>
          {reports && <Badge tone="neutral">{reports.approvedSellersCount} studios</Badge>}
        </div>
      </div>

      <div className="enku-admin-bento rounded-none border-0 sm:grid-cols-2 lg:grid-cols-4">
        <div className="enku-admin-bento__cell">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Gross Paid Merchandise
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {reports ? etb(grossMinor) : "—"}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)] tabular-nums">
            Delivery fees: {reports ? etb(deliveryMinor) : "—"}
          </p>
        </div>

        <div className="enku-admin-bento__cell">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Net Delivered Merchandise
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
            {reports ? etb(netMinor) : "—"}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)] tabular-nums">
            Refunds processed: {reports ? etb(refundsMinor) : "—"}
          </p>
        </div>

        <div className="enku-admin-bento__cell enku-admin-bento__cell--tint">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Artisan Payouts Settled
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--forest)] tabular-nums">
            {reports ? etb(payoutsMinor) : "—"}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <Meter value={payoutRatio} tone="success" className="h-1.5 flex-1" />
            <span className="text-[11px] font-semibold text-[var(--muted)] tabular-nums">
              {Math.round(payoutRatio * 100)}%
            </span>
          </div>
        </div>

        <div className="enku-admin-bento__cell enku-admin-bento__cell--forest">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/75">
            Platform Commission Earned
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
            {reports ? etb(feesMinor) : "—"}
          </p>
          <p className="mt-1 text-xs text-white/75 tabular-nums">
            Delivered conversion: {Math.round(netRatio * 100)}% of paid GMV
          </p>
        </div>
      </div>

      <div className="grid gap-4 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/65 px-5 py-3.5 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-[var(--charcoal)]">
            Delivered Share of Paid GMV
          </span>
          <div className="flex max-w-xs flex-1 items-center gap-2.5">
            <Meter value={netRatio} tone="accent" className="h-2 flex-1" />
            <span className="font-bold text-[var(--forest)] tabular-nums">
              {Math.round(netRatio * 100)}%
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-[var(--charcoal)]">
            Pending Attention Items
          </span>
          <span className="font-bold text-[var(--charcoal)] tabular-nums">
            {pendingSellers + openRefunds + staleShipments}{" "}
            across sellers, refunds &amp; shipments
          </span>
        </div>
      </div>
    </section>
  );
}

export function AdminManagementHub({
  overview,
  reports,
}: {
  overview: AdminOverview;
  reports: AdminReportsDto | null;
}) {
  const pendingSellers = overview.pendingSellersCount ?? 0;
  const pendingProducts = overview.pendingProductsCount ?? 0;
  const openRefunds =
    (overview.pendingRefundsCount ?? 0) + (overview.pendingManualRefundsCount ?? 0);
  const staleShipments = overview.staleUnacceptedShipmentsCount ?? 0;
  const activeCarts = overview.activeCartsCount ?? 0;
  const unreadNotifs = overview.unreadNotificationsCount ?? 0;
  const openEnquiries = overview.openEnquiriesCount ?? 0;
  const pendingPayouts = overview.pendingPayoutsCount ?? 0;
  const totalOrders = overview.totalOrdersCount ?? 0;

  const managementModules = [
    {
      title: t("admin.navSellers"),
      description:
        "Verify artisan applications, inspect ID & license documents, approve or suspend studios.",
      href: "/admin/sellers",
      cta: "Review applications",
      icon: Store,
      badge: pendingSellers > 0 ? `${pendingSellers} pending` : "All reviewed",
      badgeTone: pendingSellers > 0 ? ("warning" as const) : ("success" as const),
      metric: reports ? `${reports.approvedSellersCount} approved` : "Verification queue",
    },
    {
      title: t("admin.navProducts"),
      description:
        "Moderate handmade listings, inspect stock & pricing, pause or reject submissions.",
      href: "/admin/products",
      cta: "Moderate listings",
      icon: ShoppingBag,
      badge: pendingProducts > 0 ? `${pendingProducts} pending` : "Catalogue",
      badgeTone: pendingProducts > 0 ? ("warning" as const) : ("neutral" as const),
      metric: reports ? `${reports.publishedProductsCount} published` : "Moderation queue",
    },
    {
      title: t("admin.navCarts"),
      description:
        "Track immediate buyer & guest cart additions and inspect active customer carts.",
      href: "/admin/carts",
      cta: "View live carts",
      icon: ShoppingCart,
      badge: unreadNotifs > 0 ? `${unreadNotifs} alerts` : `${activeCarts} active`,
      badgeTone: unreadNotifs > 0 ? ("warning" as const) : ("accent" as const),
      metric: `${activeCarts} active buyer carts`,
    },
    {
      title: t("admin.navOrders"),
      description:
        "Inspect order timelines, monitor acceptance SLAs, and manage rank exclusions.",
      href: "/admin/orders",
      cta: "Manage orders",
      icon: PackageCheck,
      badge: staleShipments > 0 ? `${staleShipments} stale SLA` : "On schedule",
      badgeTone: staleShipments > 0 ? ("warning" as const) : ("success" as const),
      metric: `${totalOrders} total orders`,
    },
    {
      title: t("admin.navRefunds"),
      description:
        "Approve or reject buyer refund requests and record manual ETB settlements.",
      href: "/admin/refunds",
      cta: "Manage refunds",
      icon: RotateCcw,
      badge: openRefunds > 0 ? `${openRefunds} open` : "Clear",
      badgeTone: openRefunds > 0 ? ("warning" as const) : ("success" as const),
      metric: "Dispute resolution",
    },
    {
      title: t("admin.navEnquiries"),
      description:
        "Inspect buyer questions sent to artisan studios and update or answer open enquiries.",
      href: "/admin/enquiries",
      cta: "View enquiries",
      icon: MessageSquare,
      badge: openEnquiries > 0 ? `${openEnquiries} open` : "Clear",
      badgeTone: openEnquiries > 0 ? ("warning" as const) : ("neutral" as const),
      metric: "Buyer-artisan Q&A",
    },
    {
      title: t("admin.navPayouts"),
      description:
        "Issue manual ETB payout vouchers to approved studios and mark transfers paid.",
      href: "/admin/payouts",
      cta: "Open payouts",
      icon: Wallet,
      badge: pendingPayouts > 0 ? `${pendingPayouts} pending` : "Settlement",
      badgeTone: pendingPayouts > 0 ? ("warning" as const) : ("accent" as const),
      metric: reports ? etb(reports.payoutsPaidMinor) : "Payout ledger",
    },
    {
      title: t("admin.navReports"),
      description:
        "Audit marketplace ETB totals, order lifecycle distribution, and ranking anomalies.",
      href: "/admin/reports",
      cta: "View reports",
      icon: BarChart3,
      badge: "ETB Ledger",
      badgeTone: "accent" as const,
      metric: reports ? etb(reports.netDeliveredMerchandiseMinor) : "Financial ledger",
    },
    {
      title: t("admin.navUsers"),
      description:
        "Search buyer and artisan accounts, inspect roles, suspend or restore access.",
      href: "/admin/users",
      cta: "Manage users",
      icon: Users,
      badge: `${overview.totalUsers} accounts`,
      badgeTone: "neutral" as const,
      metric: "Role & access control",
    },
    {
      title: t("admin.navCategories"),
      description:
        "Create, edit, reorder, and toggle craft taxonomy across the marketplace.",
      href: "/admin/categories",
      cta: "Manage categories",
      icon: Tags,
      badge: `${overview.activeCategories}/${overview.totalCategories} active`,
      badgeTone: "neutral" as const,
      metric: "Craft taxonomy",
    },
    {
      title: t("admin.navReviews"),
      description:
        "Review verified buyer feedback and hide or restore flagged product reviews.",
      href: "/admin/reviews",
      cta: "Moderate reviews",
      icon: Star,
      badge: "Trust",
      badgeTone: "neutral" as const,
      metric: "Buyer ratings",
    },
    {
      title: t("admin.navHomepage"),
      description:
        "Curate featured handmade items, artisan spotlights, and homepage banners.",
      href: "/admin/homepage",
      cta: "Curate homepage",
      icon: Sparkles,
      badge: "Curation",
      badgeTone: "neutral" as const,
      metric: "Featured slots",
    },
    {
      title: t("admin.navContent"),
      description:
        "Edit About, Help, and DRAFT policy documents before owner confirmation.",
      href: "/admin/content",
      cta: "Edit pages",
      icon: FileText,
      badge: "CMS",
      badgeTone: "neutral" as const,
      metric: "Policy & help pages",
    },
    {
      title: t("admin.navDeliveryZones"),
      description:
        "Configure active Ethiopian delivery cities and per-shipment ETB delivery fees.",
      href: "/admin/delivery-zones",
      cta: "Manage zones",
      icon: Truck,
      badge: "Logistics",
      badgeTone: "neutral" as const,
      metric: "Service cities & fees",
    },
    {
      title: t("admin.navSettings"),
      description:
        "Configure commission rates, SLA thresholds, rankings, and delivery zones.",
      href: "/admin/settings",
      cta: "Configure rules",
      icon: SlidersHorizontal,
      badge:
        overview.unconfirmedSettingsCount > 0
          ? `${overview.unconfirmedSettingsCount} [CONFIRM]`
          : "Confirmed",
      badgeTone:
        overview.unconfirmedSettingsCount > 0 ? ("warning" as const) : ("success" as const),
      metric: "Rules & delivery zones",
    },
    {
      title: t("admin.navAuditLog"),
      description:
        "Inspect the immutable log of every admin mutation with actor and timestamp.",
      href: "/admin/audit-log",
      cta: "View audit log",
      icon: History,
      badge: "Immutable",
      badgeTone: "neutral" as const,
      metric: "Compliance trail",
    },
  ];

  return (
    <section className="enku-stage enku-admin-stage space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--forest)]">
            Marketplace Management
          </h2>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            Direct administration consoles for every marketplace operation, rule, and ledger.
          </p>
        </div>
        <Badge tone="neutral">{managementModules.length} management modules</Badge>
      </div>

      <div className="enku-admin-bento sm:grid-cols-2 lg:grid-cols-3">
        {managementModules.map((mod) => {
          const Icon = mod.icon;
          return (
            <Link
              key={mod.href}
              href={mod.href}
              className="enku-admin-bento__cell group flex min-h-40 flex-col justify-between gap-4 transition-colors hover:bg-[var(--offwhite)]"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--forest)]/10 text-[var(--forest)] transition-colors group-hover:bg-[var(--forest)] group-hover:text-white">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <Badge tone={mod.badgeTone}>{mod.badge}</Badge>
                </div>

                <div>
                  <h3 className="font-display text-base font-semibold text-[var(--charcoal)]">
                    {mod.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                    {mod.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[var(--sand-dark)]/60 pt-3 text-xs">
                <span className="font-medium text-[var(--muted)] tabular-nums">{mod.metric}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--forest)]">
                  <span>{mod.cta}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

interface OrderSlice {
  status: string;
  count: number;
  pct: number;
  fraction: number;
  dashLength: number;
  dashOffset: number;
  color: string;
}

export function AdminOrderLifecycleChart({
  ordersByStatus,
}: {
  ordersByStatus: Record<string, number>;
}) {
  const [activeStatus, setActiveStatus] = useState<string | null>(null);

  const entries = Object.entries(ordersByStatus).sort(([, a], [, b]) => b - a);
  const totalOrders = entries.reduce((sum, [, count]) => sum + count, 0);
  const safeTotal = Math.max(1, totalOrders);

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const gapPx = entries.filter(([, cnt]) => cnt > 0).length > 1 ? 3 : 0;

  let cumulativeLength = 0;
  const slices: OrderSlice[] = entries.map(([status, count]) => {
    const fraction = count / safeTotal;
    const rawArc = fraction * circumference;
    const dashLength = count > 0 ? Math.max(2, rawArc - gapPx) : 0;
    const slice: OrderSlice = {
      status,
      count,
      pct: Math.round(fraction * 100),
      fraction,
      dashLength,
      dashOffset: -cumulativeLength,
      color: statusToneVar(status),
    };
    cumulativeLength += rawArc;
    return slice;
  });

  const activeSlice = activeStatus
    ? slices.find((slice) => slice.status === activeStatus) ?? null
    : null;

  return (
    <section className="enku-admin-window enku-stage enku-admin-stage">
      <div className="enku-admin-window__chrome">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-[var(--forest)]">
            {t("admin.orderStatusChartTitle")}
          </h2>
        </div>
        <Badge tone="neutral">{totalOrders} orders</Badge>
      </div>

      <div className="p-5 sm:p-6">
        {entries.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No order records yet.</p>
        ) : (
          <div className="grid items-center gap-6 sm:grid-cols-[190px_minmax(0,1fr)]">
            {/* SVG Donut Chart */}
            <div className="relative mx-auto flex h-44 w-44 items-center justify-center">
              <svg
                data-testid="orders-lifecycle-chart"
                role="img"
                aria-label={`${t("admin.orderStatusChartTitle")}: ${slices
                  .map((s) => `${s.status} ${s.count} (${s.pct}%)`)
                  .join(", ")}`}
                viewBox="0 0 180 180"
                className="h-full w-full -rotate-90"
              >
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke="var(--sand)"
                  strokeWidth="22"
                />
                {slices.map((slice) => {
                  if (slice.count <= 0) return null;
                  const isSelected = activeStatus === slice.status;
                  const dimmed = activeStatus !== null && !isSelected;
                  return (
                    <circle
                      key={slice.status}
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth={isSelected ? 25 : 22}
                      strokeDasharray={`${slice.dashLength} ${circumference}`}
                      strokeDashoffset={slice.dashOffset}
                      strokeLinecap="butt"
                      opacity={dimmed ? 0.35 : 1}
                      className="cursor-pointer transition-all duration-200"
                      onMouseEnter={() => setActiveStatus(slice.status)}
                      onMouseLeave={() => setActiveStatus(null)}
                      onClick={() =>
                        setActiveStatus((prev) =>
                          prev === slice.status ? null : slice.status
                        )
                      }
                    />
                  );
                })}
              </svg>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                <p className="font-display text-2xl font-bold leading-none text-[var(--forest)] tabular-nums">
                  {activeSlice ? activeSlice.count : totalOrders}
                </p>
                <p className="mt-1 max-w-[100px] truncate text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  {activeSlice ? activeSlice.status : "Total orders"}
                </p>
                {activeSlice && (
                  <p className="mt-0.5 text-[11px] font-bold text-[var(--charcoal)] tabular-nums">
                    {activeSlice.pct}%
                  </p>
                )}
              </div>
            </div>

            {/* Interactive Chart Legend & Proportional Meters */}
            <ul className="space-y-2.5">
              {slices.map((slice) => {
                const isSelected = activeStatus === slice.status;
                return (
                  <li key={slice.status}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveStatus(slice.status)}
                      onMouseLeave={() => setActiveStatus(null)}
                      onClick={() =>
                        setActiveStatus((prev) =>
                          prev === slice.status ? null : slice.status
                        )
                      }
                      aria-pressed={isSelected}
                      className={cn(
                        "w-full rounded-xl border p-2.5 text-left transition-colors",
                        isSelected
                          ? "border-[var(--forest)]/45 bg-[var(--offwhite)]"
                          : "border-[var(--sand-dark)]/70 bg-white hover:bg-[var(--offwhite)]"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-[var(--charcoal)]">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: slice.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{slice.status}</span>
                        </span>
                        <span className="shrink-0 font-bold text-[var(--charcoal)] tabular-nums">
                          {slice.count} ({slice.pct}%)
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <Meter
                          value={slice.fraction}
                          tone={statusMeterTone(slice.status)}
                          className="h-1.5 flex-1"
                        />
                        <Badge tone={statusBadgeTone(slice.status)}>{slice.pct}%</Badge>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

export function AdminCategoryShareChart({ reports }: { reports: AdminReportsDto }) {
  const categories = reports.topCategories;
  const maxCategoryMinor = Math.max(1, ...categories.map((c) => c.netSalesMinor));
  const totalCategoryMinor = Math.max(
    1,
    categories.reduce((sum, c) => sum + c.netSalesMinor, 0)
  );

  return (
    <section className="enku-admin-window enku-stage enku-admin-stage">
      <div className="enku-admin-window__chrome">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-[var(--forest)]">
            {t("admin.categoryChartTitle")}
          </h2>
        </div>
        <Badge tone="neutral">{reports.publishedProductsCount} listings</Badge>
      </div>

      <div className="p-5 sm:p-6">
        {categories.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No delivered sales yet.</p>
        ) : (
          <div className="space-y-4">
            {/* Compact Column Chart */}
            <div className="rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)] p-3.5">
              <div
                className="flex h-28 items-end gap-3"
                role="img"
                aria-label={`${t("admin.categoryChartTitle")}: ${categories
                  .map((c) => `${c.categoryName} ${etb(c.netSalesMinor)}`)
                  .join(", ")}`}
              >
                {categories.map((cat, idx) => {
                  const heightPct =
                    cat.netSalesMinor > 0
                      ? Math.max(12, Math.round((cat.netSalesMinor / maxCategoryMinor) * 100))
                      : 6;
                  const barTone =
                    idx === 0
                      ? "bg-[var(--forest)]"
                      : idx === 1
                        ? "bg-[var(--clay)]"
                        : "bg-[var(--green)]";
                  return (
                    <div
                      key={cat.categoryId}
                      className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                    >
                      <span className="text-[10px] font-bold text-[var(--muted)] tabular-nums">
                        {Math.round((cat.netSalesMinor / totalCategoryMinor) * 100)}%
                      </span>
                      <div className="flex w-full flex-1 items-end">
                        <div
                          className={cn("w-full rounded-t-lg transition-all", barTone)}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="w-full truncate text-center text-[11px] font-semibold text-[var(--charcoal)]">
                        {cat.categoryName}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Category Breakdown Rows */}
            <div className="space-y-3">
              {categories.map((cat) => {
                const ratio = cat.netSalesMinor / maxCategoryMinor;
                return (
                  <div key={cat.categoryId} className="space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--charcoal)]">
                        {cat.categoryName}{" "}
                        <span className="font-normal text-[var(--muted)]">
                          ({cat.deliveredUnits} units)
                        </span>
                      </span>
                      <span className="font-bold text-[var(--charcoal)] tabular-nums">
                        {etb(cat.netSalesMinor)}
                      </span>
                    </div>
                    <Meter value={ratio} tone="accent" className="h-2 w-full" />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function AdminAnalyticsCharts({ reports }: { reports: AdminReportsDto }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <AdminOrderLifecycleChart ordersByStatus={reports.ordersByStatus} />
      <AdminCategoryShareChart reports={reports} />
    </div>
  );
}

export function AdminAnomaliesSummaryCard({
  anomalies,
}: {
  anomalies: AdminAnomalyReportDto;
}) {
  return (
    <section className="enku-admin-window enku-stage enku-admin-stage">
      <div className="enku-admin-window__chrome">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-[var(--forest)]">
            {t("admin.anomaliesHeading")}
          </h2>
        </div>
        <Link
          href="/admin/reports"
          className="text-xs font-semibold text-[var(--forest)] hover:underline"
        >
          {t("admin.reportsTitle")} →
        </Link>
      </div>

      <div className="p-5 sm:p-6">
        {anomalies.items.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-[var(--green-strong)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{t("admin.anomaliesEmpty")}</p>
          </div>
        ) : (
          <ul className="space-y-2 text-sm">
            {anomalies.items.slice(0, 4).map((item, idx) => (
              <li
                key={`${item.sellerId}-${item.kind}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--gold)]/55 bg-[var(--gold)]/12 px-3.5 py-2.5"
              >
                <span className="font-semibold text-[var(--charcoal)]">
                  {item.shopName} ·{" "}
                  <span className="font-mono text-xs uppercase text-[var(--muted)]">
                    {item.kind}
                  </span>
                </span>
                <span className="text-xs text-[var(--charcoal)]/85">{item.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
