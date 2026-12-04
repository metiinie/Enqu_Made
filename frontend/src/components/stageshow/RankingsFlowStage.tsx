"use client";

import { useCallback } from "react";
import { Award, CheckCircle2, ShieldCheck, Star, TrendingUp } from "lucide-react";
import { t } from "@/lib/i18n";
import { Badge, Card, Connector, Count, Stage, type Act, type Rect } from "./kit";
import "./enku-look.css";

interface RankingsSceneState {
  step: 0 | 1 | 2 | 3;
  deliveredOrders: number;
}

const INITIAL_RANKINGS_STATE: RankingsSceneState = {
  step: 0,
  deliveredOrders: 47,
};

const POSTER_RANKINGS_STATE: RankingsSceneState = {
  step: 3,
  deliveredOrders: 48,
};

function rightMid(r: Rect) {
  return { x: r.x + r.width, y: r.y + r.height / 2 };
}

function leftMid(r: Rect) {
  return { x: r.x, y: r.y + r.height / 2 };
}

export function RankingsFlowStage() {
  const script = useCallback(async (act: Act<RankingsSceneState>) => {
    await act.wait(300);
    await act.set({ step: 1 });
    await act.wait(650);
    await act.set({ step: 2 });
    await act.wait(650);
    await act.set({ step: 3, deliveredOrders: 48 });
    await act.wait(2800);
  }, []);

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-2xl"
      role="region"
      aria-label={t("stageshow.rankingsAria")}
    >
      <Stage<RankingsSceneState>
        width={680}
        height={290}
        compact={{ below: 420, width: 320, height: 320 }}
        initial={INITIAL_RANKINGS_STATE}
        poster={POSTER_RANKINGS_STATE}
        script={script}
        play="once"
        ground="orbs"
        className="enku-stage"
      >
        {(s, rect, layout) => {
          const isCompact = layout === "compact";
          const paidRect = rect("node-paid");
          const deliveredRect = rect("node-delivered");
          const boardRect = rect("node-board");

          return (
            <>
              <div
                style={{
                  position: "absolute",
                  inset: isCompact ? 14 : 22,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: isCompact ? 10 : 16,
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: isCompact ? "1fr" : "repeat(3, 1fr)",
                    gap: isCompact ? 10 : 28,
                    alignItems: "center",
                  }}
                >
                  <div data-target="node-paid">
                    <Card pad="small" gap={6} lift>
                      <Badge
                        tone={s.step >= 1 ? "success" : "neutral"}
                        icon={<ShieldCheck size={11} aria-hidden="true" />}
                      >
                        {t("stageshow.rankingsBadgePaid")}
                      </Badge>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 13,
                          fontWeight: 700,
                          color: "var(--ss-text-strong)",
                        }}
                      >
                        {t("stageshow.rankingsTitlePaid")}
                      </p>
                      <p style={{ margin: 0, fontSize: 11, color: "var(--ss-text)" }}>
                        {t("stageshow.rankingsMetaPaid")}
                      </p>
                    </Card>
                  </div>

                  <div data-target="node-delivered">
                    <Card pad="small" gap={6} lift>
                      <Badge
                        tone={s.step >= 2 ? "success" : "neutral"}
                        icon={<CheckCircle2 size={11} aria-hidden="true" />}
                      >
                        {t("stageshow.rankingsBadgeDelivered")}
                      </Badge>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 13,
                          fontWeight: 700,
                          color: "var(--ss-text-strong)",
                        }}
                      >
                        {t("stageshow.rankingsTitleDelivered")}
                      </p>
                      <p style={{ margin: 0, fontSize: 11, color: "var(--ss-text)" }}>
                        {t("stageshow.rankingsMetaDelivered")}
                      </p>
                    </Card>
                  </div>

                  <div data-target="node-board">
                    <Card pad="small" gap={6} lift>
                      <Badge
                        tone={s.step >= 3 ? "accent" : "neutral"}
                        icon={<TrendingUp size={11} aria-hidden="true" />}
                      >
                        {t("stageshow.rankingsBadgeBoard")}
                      </Badge>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 13,
                          fontWeight: 700,
                          color: "var(--ss-text-strong)",
                        }}
                      >
                        {t("stageshow.rankingsTitleBoard")}
                      </p>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--ss-accent-text)",
                          display: "flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Award size={12} aria-hidden="true" />
                        <span>
                          #1 · <Count value={s.deliveredOrders} duration={420} /> delivered
                        </span>
                      </p>
                    </Card>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: isCompact ? "stretch" : "flex-end",
                  }}
                >
                  <div style={{ width: isCompact ? "100%" : 320 }}>
                    <Card pad="small" tone="sunken" gap={4}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--ss-text-strong)",
                          }}
                        >
                          <Star
                            size={13}
                            aria-hidden="true"
                            style={{ color: "var(--gold)", fill: "var(--gold)" }}
                          />
                          {t("stageshow.rankingsRatingTitle")}
                        </span>
                        <Badge tone="warning">4.9 / 5</Badge>
                      </div>
                      <p style={{ margin: 0, fontSize: 11, color: "var(--ss-text)" }}>
                        {t("stageshow.rankingsRatingSub")}
                      </p>
                    </Card>
                  </div>
                </div>
              </div>

              {!isCompact && paidRect.width > 0 && deliveredRect.width > 0 && boardRect.width > 0 && (
                <>
                  <Connector
                    from={rightMid(paidRect)}
                    to={leftMid(deliveredRect)}
                    route="curve"
                    arrow
                    show={s.step >= 1}
                    label={t("stageshow.rankingsEdgeVerify")}
                  />
                  <Connector
                    from={rightMid(deliveredRect)}
                    to={leftMid(boardRect)}
                    route="curve"
                    arrow
                    show={s.step >= 2}
                    label={t("stageshow.rankingsEdgeCount")}
                  />
                </>
              )}
            </>
          );
        }}
      </Stage>
    </div>
  );
}
