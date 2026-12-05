"use client";

import { useCallback } from "react";
import { CheckCircle2, Package, Store, TrendingUp } from "lucide-react";
import { t } from "@/lib/i18n";
import {
  Badge,
  Card,
  Count,
  LockScreen,
  Notification,
  Phone,
  Stage,
  Window,
  type Act,
} from "./kit";
import "./enku-look.css";

interface SellerSceneState {
  notify: boolean;
  weeklySales: number;
  payoutReady: boolean;
}

const INITIAL_SELLER_STATE: SellerSceneState = {
  notify: false,
  weeklySales: 14200,
  payoutReady: false,
};

const POSTER_SELLER_STATE: SellerSceneState = {
  notify: true,
  weeklySales: 16050,
  payoutReady: true,
};

export function SellerOnboardingStage() {
  const script = useCallback(async (act: Act<SellerSceneState>) => {
    await act.wait(450);
    await act.set({ notify: true });
    await act.wait(500);
    await act.set({ weeklySales: 16050, payoutReady: true });
    await act.wait(2800);
  }, []);

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-2xl"
      role="region"
      aria-label={t("stageshow.sellerAria")}
    >
      <Stage<SellerSceneState>
        width={620}
        height={320}
        compact={{ below: 420, width: 320, height: 285 }}
        initial={INITIAL_SELLER_STATE}
        poster={POSTER_SELLER_STATE}
        script={script}
        play="once"
        ground="orbs"
        className="enku-stage"
      >
        {(s, _rect, layout) => {
          const isCompact = layout === "compact";

          if (isCompact) {
            return (
              <div
                style={{
                  position: "absolute",
                  inset: 14,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  gap: 10,
                }}
              >
                <Window title={t("stageshow.sellerWindowTitle")} chrome="hairline">
                  <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <span style={{ fontSize: 11, color: "var(--ss-text)" }}>
                        {t("stageshow.sellerSalesLabel")}
                      </span>
                      <Badge
                        tone={s.payoutReady ? "success" : "neutral"}
                        icon={
                          s.payoutReady ? (
                            <CheckCircle2 size={11} aria-hidden="true" />
                          ) : undefined
                        }
                      >
                        {t("stageshow.sellerPayoutBadge")}
                      </Badge>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 20,
                        fontWeight: 700,
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      <Count
                        value={s.weeklySales}
                        format={(n) => `ETB ${Math.round(n).toLocaleString("en-US")}`}
                      />
                    </p>
                  </div>
                </Window>

                <div
                  style={{
                    opacity: s.notify ? 1 : 0,
                    transform: s.notify ? "translateY(0)" : "translateY(6px)",
                    transition: "opacity 240ms ease, transform 240ms ease",
                  }}
                >
                  <Card pad="small" lift gap={4}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Package
                        size={16}
                        aria-hidden="true"
                        style={{ color: "var(--ss-accent-text)", flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <p
                          style={{
                            margin: 0,
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--ss-text-strong)",
                          }}
                        >
                          {t("stageshow.sellerAlertTitle")}
                        </p>
                        <p style={{ margin: 0, fontSize: 11, color: "var(--ss-text)" }}>
                          {t("stageshow.sellerAlertBody")}
                        </p>
                      </div>
                    </div>
                  </Card>
                </div>
              </div>
            );
          }

          return (
            <>
              <Window
                title={t("stageshow.sellerWindowTitle")}
                chrome="native"
                style={{
                  position: "absolute",
                  left: 24,
                  top: 22,
                  width: 436,
                  height: 320,
                  boxShadow: "var(--ss-shadow-hero)",
                }}
              >
                <div
                  style={{
                    padding: "16px 36px 20px 16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    height: "100%",
                    background: "var(--ss-canvas)",
                  }}
                >
                  <Card pad="small" gap={6}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <span style={{ fontSize: 11.5, color: "var(--ss-text)" }}>
                        {t("stageshow.sellerSalesLabel")}
                      </span>
                      <Badge
                        tone={s.payoutReady ? "success" : "neutral"}
                        icon={
                          s.payoutReady ? (
                            <CheckCircle2 size={11} aria-hidden="true" />
                          ) : (
                            <TrendingUp size={11} aria-hidden="true" />
                          )
                        }
                      >
                        {t("stageshow.sellerPayoutBadge")}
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
                        value={s.weeklySales}
                        format={(n) => `ETB ${Math.round(n).toLocaleString("en-US")}`}
                      />
                    </p>
                  </Card>

                  <Card pad="small" tone="sunken" gap={4}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Store
                        size={15}
                        aria-hidden="true"
                        style={{ color: "var(--ss-accent-text)" }}
                      />
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "var(--ss-text-strong)",
                        }}
                      >
                        {t("stageshow.sellerActiveLabel")}
                      </span>
                      <Badge tone="neutral">14</Badge>
                    </div>
                  </Card>
                </div>
              </Window>

              <div
                style={{
                  position: "absolute",
                  right: 22,
                  top: 28,
                  zIndex: 2,
                }}
              >
                <Phone
                  width={212}
                  frame="silver"
                  dark
                  wallpaper="linear-gradient(170deg, var(--clay-dark) 0%, var(--charcoal) 100%)"
                >
                  <LockScreen
                    size="satellite"
                    stack="top"
                    controls={false}
                    time="10:15"
                    date="Addis Ababa · EAT"
                  >
                    {s.notify && (
                      <Notification
                        icon={<Package size={14} aria-hidden="true" />}
                        title={t("stageshow.sellerAlertTitle")}
                        body={t("stageshow.sellerAlertBody")}
                        time={t("stageshow.sellerAlertNow")}
                      />
                    )}
                  </LockScreen>
                </Phone>
              </div>
            </>
          );
        }}
      </Stage>
    </div>
  );
}
