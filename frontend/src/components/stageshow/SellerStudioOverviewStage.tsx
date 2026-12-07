"use client";

import { useCallback } from "react";
import { Award, CheckCircle2, PackageCheck, Star, Wallet } from "lucide-react";

import { Badge, Card, Count, Meter, Row, Stage, Text, Window, type Act } from "./kit";
import "./enku-look.css";

interface StudioSceneState {
  ready: boolean;
  balanceBirr: number;
  fulfilmentRatio: number;
}

export interface SellerStudioOverviewStageProps {
  shopName: string;
  availableBalanceMinor: number;
  netDeliveredSalesMinor: number;
  completedOrdersCount: number;
  pendingItemsCount: number;
  publishedProductsCount: number;
  weeklyRank: number | null;
  ratingAvg: number | null;
}

export function SellerStudioOverviewStage({
  shopName,
  availableBalanceMinor,
  netDeliveredSalesMinor,
  completedOrdersCount,
  pendingItemsCount,
  publishedProductsCount,
  weeklyRank,
  ratingAvg,
}: SellerStudioOverviewStageProps) {
  const targetBalanceBirr = Math.round(availableBalanceMinor / 100);
  const startBalanceBirr = Math.max(0, Math.round(targetBalanceBirr * 0.72));

  const totalItems = completedOrdersCount + pendingItemsCount;
  const targetFulfilment = totalItems > 0 ? Math.min(1, completedOrdersCount / totalItems) : 1;

  const initialState: StudioSceneState = {
    ready: false,
    balanceBirr: startBalanceBirr,
    fulfilmentRatio: Math.max(0.25, targetFulfilment * 0.6),
  };

  const posterState: StudioSceneState = {
    ready: true,
    balanceBirr: targetBalanceBirr,
    fulfilmentRatio: targetFulfilment,
  };

  const script = useCallback(
    async (act: Act<StudioSceneState>) => {
      await act.wait(320);
      await act.set({
        ready: true,
        balanceBirr: targetBalanceBirr,
        fulfilmentRatio: targetFulfilment,
      });
      await act.wait(2200);
    },
    [targetBalanceBirr, targetFulfilment]
  );

  const formattedSales = `ETB ${Math.round(netDeliveredSalesMinor / 100).toLocaleString("en-US")}`;
  const rankLabel = weeklyRank !== null ? `Rank #${weeklyRank} EAT` : "Active Studio";
  const ratingLabel = ratingAvg !== null ? `${ratingAvg.toFixed(1)} ★` : "New Studio";

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)]"
      role="region"
      aria-label="Live Studio telemetry preview"
    >
      <Stage<StudioSceneState>
        width={500}
        height={264}
        compact={{ below: 420, width: 320, height: 240 }}
        initial={initialState}
        poster={posterState}
        script={script}
        play="once"
        ground="orbs"
        className="enku-stage enku-seller-stage"
      >
        {(s, _rect, layout) => {
          const isCompact = layout === "compact";

          if (isCompact) {
            return (
              <div
                style={{
                  position: "absolute",
                  inset: 12,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  gap: 10,
                }}
              >
                <Window title={shopName} chrome="hairline">
                  <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 600, color: "var(--ss-text)" }}>
                        Available Balance
                      </span>
                      <Badge tone="warning" icon={<Star size={10} aria-hidden="true" />}>
                        {ratingLabel}
                      </Badge>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 22,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      <Count
                        value={s.balanceBirr}
                        format={(n) => `ETB ${Math.round(n).toLocaleString("en-US")}`}
                      />
                    </p>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Meter value={s.fulfilmentRatio} tone="accent" style={{ flex: 1, height: 6 }} />
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                          color: "var(--ss-text-strong)",
                        }}
                      >
                        {Math.round(s.fulfilmentRatio * 100)}%
                      </span>
                    </div>
                  </div>
                </Window>
              </div>
            );
          }

          return (
            <Window
              title={`${shopName} · Studio Pulse`}
              chrome="native"
              toolbar={
                <Badge tone="warning" icon={<Award size={11} aria-hidden="true" />}>
                  {rankLabel}
                </Badge>
              }
              style={{
                position: "absolute",
                left: 18,
                right: 18,
                top: 16,
                bottom: -14,
                boxShadow: "var(--ss-shadow-hero)",
              }}
            >
              <div
                style={{
                  padding: "14px 16px 24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  height: "100%",
                  background: "var(--ss-canvas)",
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1.25fr 1fr",
                    gap: 10,
                  }}
                >
                  <Card pad="small" gap={6}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--ss-text)",
                        }}
                      >
                        <Wallet size={12} aria-hidden="true" style={{ color: "var(--seller-info)" }} />
                        Available Balance
                      </span>
                      <Badge
                        tone={s.ready ? "accent" : "neutral"}
                        icon={s.ready ? <CheckCircle2 size={10} aria-hidden="true" /> : undefined}
                      >
                        ETB
                      </Badge>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 21,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      <Count
                        value={s.balanceBirr}
                        format={(n) => `ETB ${Math.round(n).toLocaleString("en-US")}`}
                      />
                    </p>
                  </Card>

                  <Card pad="small" gap={6}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 600, color: "var(--ss-text)" }}>
                        Rating
                      </span>
                      <Badge tone="warning" icon={<Star size={10} aria-hidden="true" />}>
                        {ratingLabel}
                      </Badge>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 14,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      {publishedProductsCount} listings
                    </p>
                    <span style={{ fontSize: 11, color: "var(--ss-text)" }}>
                      Sales: {formattedSales}
                    </span>
                  </Card>
                </div>

                <Card pad="small" flush>
                  <Row
                    pad={10}
                    lead={
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          background: "var(--ss-accent-soft)",
                          color: "var(--ss-text-strong)",
                        }}
                      >
                        <PackageCheck size={13} aria-hidden="true" />
                      </span>
                    }
                    title={
                      <Text style={{ fontSize: 12, fontWeight: 600 }}>
                        Fulfilment completion
                      </Text>
                    }
                    subtitle={
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                        <Meter value={s.fulfilmentRatio} tone="accent" style={{ flex: 1, height: 6 }} />
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            fontVariantNumeric: "tabular-nums",
                            color: "var(--ss-text-strong)",
                          }}
                        >
                          {Math.round(s.fulfilmentRatio * 100)}%
                        </span>
                      </div>
                    }
                    meta={
                      <Badge tone={pendingItemsCount > 0 ? "warning" : "success"}>
                        {pendingItemsCount > 0 ? `${pendingItemsCount} active` : "Caught up"}
                      </Badge>
                    }
                  />
                </Card>
              </div>
            </Window>
          );
        }}
      </Stage>
    </div>
  );
}
