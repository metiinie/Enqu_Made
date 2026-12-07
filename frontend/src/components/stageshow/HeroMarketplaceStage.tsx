"use client";

import { useCallback } from "react";
import { Check, ShieldCheck, ShoppingBag, Truck } from "lucide-react";

import { t } from "@/lib/i18n";
import { Badge, Bar, Button, Card, Count, Stage, Text, Window, type Act } from "./kit";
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

const REST_CURSOR = {
  wide: { x: 420, y: 84 },
  compact: { x: 248, y: 64 },
};

function JebenaArtwork({ size = 44 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
    >
      <ellipse
        cx="24"
        cy="33"
        rx="12"
        ry="10"
        fill="var(--clay)"
      />
      <path
        d="M20 13H28L26.5 24H21.5L20 13Z"
        fill="var(--clay-strong)"
      />
      <rect x="19" y="10" width="10" height="3.2" rx="1.6" fill="var(--charcoal)" />
      <path
        d="M27 21C33 21 35 26 34 31"
        stroke="var(--clay-strong)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M15 29L9 19"
        stroke="var(--clay-strong)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M15 33H33"
        stroke="var(--gold)"
        strokeWidth="1.6"
        strokeDasharray="2.5 2"
      />
    </svg>
  );
}

function TibebWeaveArtwork() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="var(--offwhite)" />
      <path d="M4 11H28" stroke="var(--clay)" strokeWidth="2.2" />
      <path d="M4 16L10 12L16 16L22 12L28 16" stroke="var(--gold)" strokeWidth="1.8" />
      <path d="M4 21H28" stroke="var(--green)" strokeWidth="2.2" />
    </svg>
  );
}

export function HeroMarketplaceStage() {
  const script = useCallback(async (act: Act<HeroSceneState>) => {
    await act.wait(420);
    await act.move("add-btn");
    await act.wait(200);
    await act.click("add-btn");
    await act.set({ added: true, bagCount: 2 });
    await act.wait(380);
    await act.set({ showReceipt: true });
    await act.wait(380);
    await act.set({ paidConfirmed: true });
    await act.move("rest");
    await act.wait(2500);
    await act.set({ showReceipt: false, paidConfirmed: false });
    await act.wait(280);
    await act.set(INITIAL_HERO_STATE);
  }, []);

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-2xl"
      role="region"
      aria-label={t("stageshow.heroAria")}
    >
      <Stage<HeroSceneState>
        width={560}
        height={396}
        compact={{ below: 420, width: 328, height: 300 }}
        initial={INITIAL_HERO_STATE}
        poster={POSTER_HERO_STATE}
        script={script}
        play="loop"
        cursor={{
          at: REST_CURSOR,
          style: "arrow",
          ripple: true,
        }}
        className="enku-stage enku-hero-well"
      >
        {(s, _rect, layout) => {
          const isCompact = layout === "compact";

          if (isCompact) {
            return (
              <>
                {/* Compact design: pinned top, deliberate bottom bleed */}
                <Window
                  title={t("stageshow.heroWindowTitle")}
                  chrome="hairline"
                  className="enku-hero-win"
                  style={{
                    position: "absolute",
                    left: 14,
                    top: 14,
                    width: 300,
                    height: 312,
                  }}
                >
                  <div
                    style={{
                      padding: 13,
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                      height: "100%",
                      background: "var(--ss-canvas)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: "var(--ss-accent-text)",
                        }}
                      >
                        {t("stageshow.heroTagVerified")}
                      </Text>
                      <Badge
                        tone={s.added ? "accent" : "neutral"}
                        icon={<ShoppingBag size={11} aria-hidden="true" />}
                      >
                        <Count value={s.bagCount} duration={380} />
                      </Badge>
                    </div>

                    <Card pad="small" gap={8}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div
                          className="enku-ss-swatch--clay"
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 10,
                            flexShrink: 0,
                            display: "grid",
                            placeItems: "center",
                          }}
                        >
                          <JebenaArtwork size={36} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: "var(--ss-text-strong)",
                              lineHeight: 1.25,
                            }}
                          >
                            {t("stageshow.heroItemPottery")}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: "var(--ss-text)",
                              marginTop: 2,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {t("stageshow.heroItemPotterySub")}
                          </div>
                        </div>
                      </div>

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
                            fontVariantNumeric: "tabular-nums",
                            color: "var(--ss-text-strong)",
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
                    </Card>

                    {/* Quiet filler row bleeding off the bottom edge */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <Card pad="small" tone="sunken" gap={6}>
                        <Bar w={68} h={7} r={3.5} tone={3} />
                        <Bar w={44} h={6} r={3} tone={2} />
                      </Card>
                      <Card pad="small" tone="sunken" gap={6}>
                        <Bar w={56} h={7} r={3.5} tone={3} />
                        <Bar w={48} h={6} r={3} tone={2} />
                      </Card>
                    </div>
                  </div>
                </Window>

                {/* Chromeless Verified Payment Satellite */}
                <div
                  className="enku-hero-satellite"
                  style={{
                    position: "absolute",
                    left: 20,
                    right: 20,
                    bottom: 12,
                    padding: "10px 12px",
                    opacity: s.showReceipt ? 1 : 0,
                    transform: s.showReceipt ? "translateY(0)" : "translateY(10px)",
                    transition:
                      "opacity 260ms ease, transform 300ms cubic-bezier(0.22, 1, 0.36, 1)",
                    pointerEvents: "none",
                  }}
                >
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
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      {t("stageshow.heroPayProvider")}
                    </span>
                    <Badge
                      tone={s.paidConfirmed ? "success" : "warning"}
                      dot={!s.paidConfirmed}
                      icon={
                        s.paidConfirmed ? <ShieldCheck size={11} aria-hidden="true" /> : undefined
                      }
                    >
                      {s.paidConfirmed ? t("stageshow.heroPayStatus") : "ETB 1,450"}
                    </Badge>
                  </div>
                  <div
                    style={{
                      marginTop: 6,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 11,
                      color: "var(--ss-text)",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Truck size={11} aria-hidden="true" />
                      {t("stageshow.heroPayEta")}
                    </span>
                    <span
                      style={{
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      ETB 1,450
                    </span>
                  </div>
                </div>

                <span
                  data-target="rest"
                  style={{
                    position: "absolute",
                    left: REST_CURSOR.compact.x,
                    top: REST_CURSOR.compact.y,
                  }}
                />
              </>
            );
          }

          /* Wide Corner-Bleed + Sidebar-Overlapping Satellite Composition */
          return (
            <>
              <Window
                url={t("stageshow.heroUrl")}
                urlShape="pill"
                chrome="native"
                className="enku-hero-win"
                style={{
                  position: "absolute",
                  left: 34,
                  top: 22,
                  width: 566,
                  height: 416,
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "114px minmax(0, 1fr)",
                    height: "100%",
                    background: "var(--ss-canvas)",
                  }}
                >
                  {/* Full-height quiet atelier filter rail (satellite covers only this filler) */}
                  <aside
                    style={{
                      padding: "16px 14px",
                      borderRight: "1px solid var(--ss-line-faint)",
                      background: "color-mix(in srgb, var(--sand) 45%, white)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 11,
                    }}
                  >
                    <Bar w={46} h={7} r={3.5} tone={4} style={{ marginBottom: 4 }} />
                    <Bar w={72} h={7} r={3.5} tone={5} />
                    <Bar w={58} h={7} r={3.5} tone={2} />
                    <Bar w={64} h={7} r={3.5} tone={2} />
                    <Bar w={50} h={7} r={3.5} tone={2} />
                    <Bar w={68} h={7} r={3.5} tone={2} />
                  </aside>

                  {/* Storefront main column */}
                  <div
                    style={{
                      padding: "16px 18px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 13,
                    }}
                  >
                    {/* Header bar — whole inside visible crop (right edge at 560 => visible width 412px) */}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingRight: 52,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "var(--ss-accent-text)",
                        }}
                      >
                        {t("stageshow.heroTagVerified")}
                      </Text>
                      <Badge
                        tone={s.added ? "accent" : "neutral"}
                        icon={<ShoppingBag size={11} aria-hidden="true" />}
                      >
                        <Count value={s.bagCount} duration={400} />
                      </Badge>
                    </div>

                    {/* Focal craft card — strictly whole inside visible crop */}
                    <div style={{ paddingRight: 52 }}>
                      <Card pad="small" gap={10}>
                        <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
                          <div
                            className="enku-ss-swatch--clay"
                            style={{
                              width: 62,
                              height: 62,
                              borderRadius: 12,
                              flexShrink: 0,
                              display: "grid",
                              placeItems: "center",
                            }}
                          >
                            <JebenaArtwork size={46} />
                          </div>

                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: 13.5,
                                fontWeight: 700,
                                color: "var(--ss-text-strong)",
                                lineHeight: 1.25,
                              }}
                            >
                              {t("stageshow.heroItemPottery")}
                            </div>
                            <div
                              style={{
                                fontSize: 11.5,
                                color: "var(--ss-text)",
                                marginTop: 3,
                              }}
                            >
                              {t("stageshow.heroItemPotterySub")}
                            </div>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                fontVariantNumeric: "tabular-nums",
                                color: "var(--ss-text-strong)",
                                marginTop: 6,
                              }}
                            >
                              ETB 1,450
                            </div>
                          </div>

                          <Button
                            data-target="add-btn"
                            variant={s.added ? "secondary" : "primary"}
                            size="medium"
                            style={{ whiteSpace: "nowrap", flexShrink: 0 }}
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
                      </Card>
                    </div>

                    {/* Secondary shelf — right/bottom filler bleeds cleanly off stage edge */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "206px 206px",
                        gap: 12,
                      }}
                    >
                      <Card pad="small" tone="sunken" gap={8}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div
                            className="enku-ss-swatch--green"
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 9,
                              flexShrink: 0,
                              display: "grid",
                              placeItems: "center",
                            }}
                          >
                            <TibebWeaveArtwork />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: 12,
                                fontWeight: 600,
                                color: "var(--ss-text-strong)",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {t("stageshow.heroItemWeaving")}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                fontVariantNumeric: "tabular-nums",
                                color: "var(--ss-text)",
                                marginTop: 2,
                              }}
                            >
                              ETB 1,850
                            </div>
                          </div>
                        </div>
                        <Bar w="78%" h={6} r={3} tone={2} />
                      </Card>

                      {/* Neighbor filler card deliberately cropped by right/bottom stage edge */}
                      <Card pad="small" tone="sunken" gap={8}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div
                            className="enku-ss-swatch--gold"
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 9,
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <Bar w={92} h={8} r={4} tone={3} />
                            <Bar w={56} h={6} r={3} tone={2} />
                          </div>
                        </div>
                        <Bar w={120} h={6} r={3} tone={2} />
                      </Card>
                    </div>
                  </div>
                </div>
              </Window>

              {/* Overlapping Verified Payment Satellite straddling the window's left edge over sidebar filler */}
              <div
                className="enku-hero-satellite"
                style={{
                  position: "absolute",
                  left: 16,
                  bottom: 18,
                  width: 268,
                  padding: "12px 14px",
                  opacity: s.showReceipt ? 1 : 0,
                  transform: s.showReceipt ? "translateY(0)" : "translateY(12px)",
                  transition:
                    "opacity 280ms ease, transform 320ms cubic-bezier(0.22, 1, 0.36, 1)",
                  pointerEvents: "none",
                }}
              >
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
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: "var(--ss-text-strong)",
                    }}
                  >
                    {t("stageshow.heroPayProvider")}
                  </span>
                  <Badge
                    tone={s.paidConfirmed ? "success" : "warning"}
                    dot={!s.paidConfirmed}
                    icon={
                      s.paidConfirmed ? <ShieldCheck size={11} aria-hidden="true" /> : undefined
                    }
                  >
                    {s.paidConfirmed ? t("stageshow.heroPayStatus") : "ETB 1,450"}
                  </Badge>
                </div>

                <div
                  style={{
                    marginTop: 8,
                    paddingTop: 8,
                    borderTop: "1px solid var(--ss-line-faint)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 11.5,
                    color: "var(--ss-text)",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Truck size={12} aria-hidden="true" />
                    {t("stageshow.heroPayEta")}
                  </span>
                  <span
                    style={{
                      fontWeight: 700,
                      fontVariantNumeric: "tabular-nums",
                      color: "var(--ss-text-strong)",
                    }}
                  >
                    ETB 1,450
                  </span>
                </div>
              </div>

              <span
                data-target="rest"
                style={{
                  position: "absolute",
                  left: REST_CURSOR.wide.x,
                  top: REST_CURSOR.wide.y,
                }}
              />
            </>
          );
        }}
      </Stage>
    </div>
  );
}
