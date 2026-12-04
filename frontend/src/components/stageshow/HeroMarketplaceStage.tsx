"use client";

import { useCallback } from "react";
import { Check, Package, ShieldCheck, ShoppingBag, Sparkles, Truck } from "lucide-react";
import { t } from "@/lib/i18n";
import {
  Badge,
  BrandMark,
  Button,
  Card,
  Count,
  Stage,
  Window,
  type Act,
} from "./kit";
import "./enku-look.css";

interface HeroSceneState {
  added: boolean;
  bagCount: number;
  showReceipt: boolean;
  paidConfirmed: boolean;
}

const INITIAL_HERO_STATE: HeroSceneState = {
  added: false,
  bagCount: 1,
  showReceipt: false,
  paidConfirmed: false,
};

const POSTER_HERO_STATE: HeroSceneState = {
  added: true,
  bagCount: 2,
  showReceipt: true,
  paidConfirmed: true,
};

export function HeroMarketplaceStage() {
  const script = useCallback(async (act: Act<HeroSceneState>) => {
    await act.wait(450);
    await act.move("add-btn");
    await act.wait(220);
    await act.click("add-btn");
    await act.set({ added: true, bagCount: 2 });
    await act.wait(450);
    await act.set({ showReceipt: true });
    await act.wait(420);
    await act.set({ paidConfirmed: true });
    await act.wait(2600);
  }, []);

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-2xl"
      role="region"
      aria-label={t("stageshow.heroAria")}
    >
      <Stage<HeroSceneState>
        width={540}
        height={390}
        compact={{ below: 420, width: 320, height: 290 }}
        initial={INITIAL_HERO_STATE}
        poster={POSTER_HERO_STATE}
        script={script}
        play="loop"
        ground="orbs"
        cursor={{
          at: { wide: "hero-browse", compact: "add-btn" },
          style: "arrow",
          ripple: true,
        }}
        className="enku-stage"
      >
        {(s, _rect, layout) => {
          const isCompact = layout === "compact";
          return (
            <>
              <div
                style={{
                  position: "absolute",
                  inset: isCompact ? "14px 12px" : "22px 26px 40px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                }}
              >
                <Window
                  url={isCompact ? undefined : t("stageshow.heroUrl")}
                  title={isCompact ? t("stageshow.heroWindowTitle") : undefined}
                  urlShape="pill"
                  chrome={isCompact ? "hairline" : "native"}
                  style={{ width: "100%" }}
                >
                  <div
                    style={{
                      padding: isCompact ? 12 : 16,
                      display: "flex",
                      flexDirection: "column",
                      gap: isCompact ? 10 : 12,
                      background: "var(--ss-canvas)",
                    }}
                  >
                    <div
                      data-target="hero-browse"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <Sparkles
                          size={14}
                          aria-hidden="true"
                          style={{ color: "var(--ss-accent-text)" }}
                        />
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--ss-text-strong)",
                          }}
                        >
                          {t("stageshow.heroTagVerified")}
                        </span>
                      </div>
                      <Badge
                        tone={s.added ? "accent" : "neutral"}
                        icon={<ShoppingBag size={11} aria-hidden="true" />}
                      >
                        <Count value={s.bagCount} duration={420} />
                      </Badge>
                    </div>

                    <Card pad="small" gap={8}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: isCompact ? 10 : 12,
                        }}
                      >
                        <div
                          className="enku-ss-swatch--clay"
                          style={{
                            width: isCompact ? 44 : 60,
                            height: isCompact ? 44 : 60,
                            borderRadius: 10,
                            flexShrink: 0,
                            display: "grid",
                            placeItems: "center",
                          }}
                        >
                          <Package
                            size={isCompact ? 18 : 24}
                            aria-hidden="true"
                            style={{ color: "var(--clay-strong)" }}
                          />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <p
                            style={{
                              fontSize: isCompact ? 12.5 : 13.5,
                              fontWeight: 700,
                              color: "var(--ss-text-strong)",
                              lineHeight: 1.25,
                              margin: 0,
                            }}
                          >
                            {t("stageshow.heroItemPottery")}
                          </p>
                          <p
                            style={{
                              fontSize: 11,
                              color: "var(--ss-text)",
                              margin: "3px 0 0",
                              whiteSpace: isCompact ? "nowrap" : "normal",
                              overflow: isCompact ? "hidden" : "visible",
                              textOverflow: isCompact ? "ellipsis" : "clip",
                            }}
                          >
                            {t("stageshow.heroItemPotterySub")}
                          </p>
                          {!isCompact && (
                            <p
                              style={{
                                fontSize: 12.5,
                                fontWeight: 700,
                                color: "var(--ss-accent-text)",
                                margin: "5px 0 0",
                              }}
                            >
                              ETB 1,450
                            </p>
                          )}
                        </div>
                        {!isCompact && (
                          <Button
                            data-target="add-btn"
                            variant={s.added ? "secondary" : "primary"}
                            size="medium"
                            icon={
                              s.added ? (
                                <Check size={12} aria-hidden="true" />
                              ) : (
                                <ShoppingBag size={12} aria-hidden="true" />
                              )
                            }
                          >
                            {s.added ? t("stageshow.heroAdded") : t("stageshow.heroAdd")}
                          </Button>
                        )}
                      </div>
                      {isCompact && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            paddingTop: 2,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: "var(--ss-accent-text)",
                            }}
                          >
                            ETB 1,450
                          </span>
                          <Button
                            data-target="add-btn"
                            variant={s.added ? "secondary" : "primary"}
                            size="small"
                            icon={
                              s.added ? (
                                <Check size={12} aria-hidden="true" />
                              ) : (
                                <ShoppingBag size={12} aria-hidden="true" />
                              )
                            }
                          >
                            {s.added ? t("stageshow.heroAdded") : t("stageshow.heroAdd")}
                          </Button>
                        </div>
                      )}
                    </Card>

                    {!isCompact && (
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: 10,
                        }}
                      >
                        <Card pad="small" tone="sunken" gap={4}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div
                              className="enku-ss-swatch--green"
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <p
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: "var(--ss-text-strong)",
                                  margin: 0,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {t("stageshow.heroItemWeaving")}
                              </p>
                              <p
                                style={{
                                  fontSize: 11,
                                  color: "var(--ss-text)",
                                  margin: "2px 0 0",
                                }}
                              >
                                ETB 1,850
                              </p>
                            </div>
                          </div>
                        </Card>
                        <Card pad="small" tone="sunken" gap={4}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div
                              className="enku-ss-swatch--gold"
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <p
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: "var(--ss-text-strong)",
                                  margin: 0,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {t("stageshow.heroItemBasket")}
                              </p>
                              <p
                                style={{
                                  fontSize: 11,
                                  color: "var(--ss-text)",
                                  margin: "2px 0 0",
                                }}
                              >
                                ETB 2,300
                              </p>
                            </div>
                          </div>
                        </Card>
                      </div>
                    )}
                  </div>
                </Window>
              </div>

              <div
                style={{
                  position: "absolute",
                  right: isCompact ? 14 : 24,
                  bottom: isCompact ? 12 : 16,
                  width: isCompact ? 228 : 264,
                  opacity: s.showReceipt ? 1 : 0,
                  transform: s.showReceipt ? "translateY(0)" : "translateY(10px)",
                  transition: "opacity 260ms ease, transform 280ms cubic-bezier(0.22, 1, 0.36, 1)",
                  pointerEvents: "none",
                }}
              >
                <Card pad="small" lift gap={8}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <BrandMark name={t("stageshow.heroPayProvider")} size={22} />
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "var(--ss-text-strong)",
                        }}
                      >
                        {t("stageshow.heroPayProvider")}
                      </span>
                    </div>
                    <Badge
                      tone={s.paidConfirmed ? "success" : "warning"}
                      dot={!s.paidConfirmed}
                      icon={s.paidConfirmed ? <ShieldCheck size={11} aria-hidden="true" /> : undefined}
                    >
                      {s.paidConfirmed ? t("stageshow.heroPayStatus") : "ETB 1,450"}
                    </Badge>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 11,
                      color: "var(--ss-text)",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Truck size={12} aria-hidden="true" />
                      {t("stageshow.heroPayEta")}
                    </span>
                    <span style={{ fontWeight: 700, color: "var(--ss-text-strong)" }}>
                      ETB 1,450
                    </span>
                  </div>
                </Card>
              </div>
            </>
          );
        }}
      </Stage>
    </div>
  );
}
