"use client";

import { useCallback } from "react";
import { CheckCircle2, Landmark, ShieldCheck, Wallet } from "lucide-react";

import { Badge, Card, Count, Meter, Row, Stage, Text, Window, type Act } from "./kit";
import "./enku-look.css";

interface PayoutsWalletSceneState {
  availableBirr: number;
  paidRatio: number;
  settled: boolean;
}

export interface SellerPayoutsWalletStageProps {
  availableBalanceMinor: number;
  paidPayoutsMinor: number;
  pendingPayoutsMinor: number;
  estimatedNetEarningsMinor: number;
  payoutMethodConfigured: boolean;
  providerLabel: string | null;
  maskedAccount: string | null;
}

export function SellerPayoutsWalletStage({
  availableBalanceMinor,
  paidPayoutsMinor,
  pendingPayoutsMinor,
  estimatedNetEarningsMinor,
  payoutMethodConfigured,
  providerLabel,
  maskedAccount,
}: SellerPayoutsWalletStageProps) {
  const targetAvailableBirr = Math.round(availableBalanceMinor / 100);
  const startAvailableBirr = Math.max(0, Math.round(targetAvailableBirr * 0.72));
  const pool = Math.max(
    1,
    estimatedNetEarningsMinor > 0
      ? estimatedNetEarningsMinor
      : paidPayoutsMinor + pendingPayoutsMinor + Math.max(0, availableBalanceMinor)
  );
  const targetPaidRatio = Math.min(1, Math.max(0, paidPayoutsMinor / pool));

  const initialState: PayoutsWalletSceneState = {
    availableBirr: startAvailableBirr,
    paidRatio: Math.max(0.1, targetPaidRatio * 0.65),
    settled: false,
  };

  const posterState: PayoutsWalletSceneState = {
    availableBirr: targetAvailableBirr,
    paidRatio: targetPaidRatio,
    settled: true,
  };

  const script = useCallback(
    async (act: Act<PayoutsWalletSceneState>) => {
      await act.wait(300);
      await act.set({
        availableBirr: targetAvailableBirr,
        paidRatio: targetPaidRatio,
        settled: true,
      });
      await act.wait(2200);
    },
    [targetAvailableBirr, targetPaidRatio]
  );

  const channelSummary = payoutMethodConfigured
    ? `${providerLabel ?? "Bank"} · ${maskedAccount ?? "Verified"}`
    : "Add settlement account below";

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)]"
      role="region"
      aria-label="Live payout wallet and settlement channel preview"
    >
      <Stage<PayoutsWalletSceneState>
        width={480}
        height={236}
        compact={{ below: 420, width: 320, height: 220 }}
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
                }}
              >
                <Window title="Settlement Wallet" chrome="hairline">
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
                      <Badge tone={payoutMethodConfigured ? "success" : "warning"}>
                        {payoutMethodConfigured ? "Verified" : "Setup"}
                      </Badge>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 20,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      <Count
                        value={s.availableBirr}
                        format={(n) => `ETB ${Math.round(n).toLocaleString("en-US")}`}
                      />
                    </p>
                    <Meter value={s.paidRatio} tone="accent" style={{ width: "100%", height: 6 }} />
                  </div>
                </Window>
              </div>
            );
          }

          return (
            <Window
              title="Artisan Wallet · ETB Settlement"
              chrome="native"
              toolbar={
                <Badge
                  tone={payoutMethodConfigured ? "success" : "warning"}
                  icon={
                    payoutMethodConfigured ? <ShieldCheck size={11} aria-hidden="true" /> : undefined
                  }
                >
                  {payoutMethodConfigured ? "Encrypted Active" : "Setup Needed"}
                </Badge>
              }
              style={{
                position: "absolute",
                left: 16,
                right: 16,
                top: 14,
                bottom: -14,
                boxShadow: "var(--ss-shadow-hero)",
              }}
            >
              <div
                style={{
                  padding: "12px 16px 24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  height: "100%",
                  background: "var(--ss-canvas)",
                }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 10 }}>
                  <Card pad="small" gap={4}>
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
                        <Wallet size={12} aria-hidden="true" />
                        Available Balance
                      </span>
                      <Badge tone="accent">ETB</Badge>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 20,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      <Count
                        value={s.availableBirr}
                        format={(n) => `ETB ${Math.round(n).toLocaleString("en-US")}`}
                      />
                    </p>
                  </Card>

                  <Card pad="small" gap={4}>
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
                      <Landmark size={12} aria-hidden="true" />
                      Payout Account
                    </span>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      {channelSummary}
                    </p>
                    <span style={{ fontSize: 10.5, color: "var(--ss-text)" }}>
                      {pendingPayoutsMinor > 0
                        ? `Pending: ETB ${Math.round(pendingPayoutsMinor / 100).toLocaleString("en-US")}`
                        : "Manual settlement"}
                    </span>
                  </Card>
                </div>

                <Card pad="small" flush>
                  <Row
                    pad={9}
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
                        <CheckCircle2 size={13} aria-hidden="true" />
                      </span>
                    }
                    title={<Text style={{ fontSize: 12, fontWeight: 600 }}>Settled share of net earnings</Text>}
                    subtitle={
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                        <Meter value={s.paidRatio} tone="accent" style={{ flex: 1, height: 6 }} />
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            fontVariantNumeric: "tabular-nums",
                            color: "var(--ss-text-strong)",
                          }}
                        >
                          {Math.round(s.paidRatio * 100)}%
                        </span>
                      </div>
                    }
                    meta={<Badge tone={s.settled ? "success" : "neutral"}>EAT</Badge>}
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
