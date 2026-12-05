"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Award, ShieldCheck, Star, Truck } from "lucide-react";

import { t } from "@/lib/i18n";
import {
  Badge,
  Bar,
  Count,
  Meter,
  Row,
  Stage,
  Text,
  Window,
  useIsomorphicLayoutEffect,
  useReducedMotion,
  type Act,
} from "./kit";
import "./enku-look.css";

interface BentoBeat {
  on: boolean;
  settled?: boolean;
}

const BEFORE_BEAT: BentoBeat = { on: false, settled: false };
const AFTER_BEAT: BentoBeat = { on: true, settled: true };

function usePictureWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);

  useIsomorphicLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      if (node.clientWidth > 0) setWidth(node.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}

function useInViewOnce(delayMs: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        io.disconnect();
        timer = window.setTimeout(() => setSeen(true), delayMs);
      },
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [delayMs]);

  return [ref, seen] as const;
}

function BentoTile({
  area,
  title,
  children,
  picture,
}: {
  area: "escrow" | "stat" | "regions" | "fairness";
  title?: ReactNode;
  children?: ReactNode;
  picture?: ReactNode;
}) {
  return (
    <div className={`eb-cell eb-cell--${area}`}>
      {title ? (
        <p className="eb-copy">
          <b>{title}</b> {children}
        </p>
      ) : (
        children
      )}
      {picture}
    </div>
  );
}

/* ---------------- 1. Escrow Quote Window (2x1 Hero Cell) ---------------- */

function EscrowTile() {
  const [ref, width] = usePictureWidth();
  const script = useCallback(async (act: Act<BentoBeat>) => {
    await act.wait(320);
    await act.set({ on: true });
    await act.wait(520);
    await act.set({ on: true, settled: true });
  }, []);

  const isNarrow = width < 440;

  return (
    <BentoTile
      area="escrow"
      title={t("stageshow.bentoEscrowTitle")}
      picture={
        <div
          ref={ref}
          className="eb-picture overflow-hidden"
          role="region"
          aria-label={t("stageshow.bentoEscrowAria")}
        >
          <Stage<BentoBeat>
            width={width}
            height={240}
            initial={BEFORE_BEAT}
            poster={AFTER_BEAT}
            play="once"
            script={script}
            className="enku-stage eb-stage"
          >
            {(s) => (
              <Window
                title={t("stageshow.bentoEscrowWindow")}
                chrome="hairline"
                className="eb-escrow-win"
              >
                <div
                  style={{
                    padding: isNarrow ? "12px 44px 16px 14px" : "14px 52px 18px 18px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    height: "100%",
                    background: "var(--ss-surface)",
                  }}
                >
                  <Row
                    pad={0}
                    title={
                      <Text style={{ fontSize: 12.5, fontWeight: 600 }}>
                        {t("stageshow.bentoEscrowItem")}
                      </Text>
                    }
                    subtitle={
                      isNarrow ? undefined : (
                        <Bar w={96} h={6} r={3} tone={2} style={{ marginTop: 4 }} />
                      )
                    }
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      ETB 2,400
                    </Text>
                  </Row>

                  <Row
                    pad={0}
                    title={
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 12,
                          color: "var(--ss-text)",
                        }}
                      >
                        <Truck size={12} aria-hidden="true" />
                        {t("stageshow.bentoEscrowDelivery")}
                      </span>
                    }
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      ETB 120
                    </Text>
                  </Row>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      paddingTop: 4,
                    }}
                  >
                    <Meter className="eb-meter" value={s.on ? 1 : 0.15} />
                    <Badge
                      tone={s.settled ? "success" : "neutral"}
                      icon={
                        s.settled ? <ShieldCheck size={11} aria-hidden="true" /> : undefined
                      }
                    >
                      {t("stageshow.bentoEscrowBadge")}
                    </Badge>
                  </div>

                  <div
                    style={{
                      marginTop: 2,
                      paddingTop: 10,
                      borderTop: "1px solid var(--ss-line-faint)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: 700 }}>
                      {t("stageshow.bentoEscrowTotal")}
                    </Text>
                    <span
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      <Count
                        value={s.settled ? 2520 : 2400}
                        duration={550}
                        format={(n) => `ETB ${Math.round(n).toLocaleString("en-US")}`}
                      />
                    </span>
                  </div>
                </div>
              </Window>
            )}
          </Stage>
        </div>
      }
    >
      {t("stageshow.bentoEscrowBody")}
    </BentoTile>
  );
}

/* ---------------- 2. 100% Human-Reviewed Studios Stat (1x1 Cell) ---------------- */

function VerifiedStatTile() {
  const reduced = useReducedMotion();
  const [ref, seen] = useInViewOnce(280);

  return (
    <BentoTile area="stat">
      <div
        ref={ref}
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          height: "100%",
          padding: "24px var(--eb-pad) 26px",
          boxSizing: "border-box",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontSize: 14,
            fontWeight: 700,
            color: "var(--charcoal)",
          }}
        >
          <ShieldCheck
            size={17}
            aria-hidden="true"
            style={{ color: "var(--green-strong)", flexShrink: 0 }}
          />
          {t("stageshow.bentoStatLead")}
        </span>

        <div>
          <div
            className="font-display"
            style={{
              fontSize: 64,
              lineHeight: 1,
              fontWeight: 600,
              color: "var(--charcoal)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <Count value={seen || reduced ? 100 : 0} duration={1100} />
            <span
              style={{
                fontSize: 32,
                marginLeft: 2,
                color: "var(--clay-strong)",
              }}
            >
              %
            </span>
          </div>
          <p
            style={{
              margin: "10px 0 0",
              maxWidth: 250,
              fontSize: 13.5,
              lineHeight: 1.45,
              color: "var(--muted)",
            }}
          >
            {t("stageshow.bentoStatLabel")}
          </p>
        </div>
      </div>
    </BentoTile>
  );
}

/* ---------------- 3. Ethiopian Craft Cities Network (1x1 Diagram Cell) ---------------- */

const ADDIS_HUB = { id: "Addis Ababa", x: 152, y: 112 };
const CRAFT_CITIES = [
  { id: "Axum", x: 132, y: 30 },
  { id: "Gondar", x: 66, y: 58 },
  { id: "Lalibela", x: 224, y: 56 },
  { id: "Bahir Dar", x: 58, y: 122 },
  { id: "Jimma", x: 74, y: 174 },
  { id: "Hawassa", x: 206, y: 176 },
];

function arcPath(a: { x: number; y: number }, b: { x: number; y: number }) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  return `M${a.x} ${a.y} Q${mx} ${my - dist * 0.18} ${b.x} ${b.y}`;
}

function RegionsTile() {
  const [ref, width] = usePictureWidth();
  const script = useCallback(async (act: Act<BentoBeat>) => {
    await act.wait(420);
    await act.set({ on: true, settled: true });
  }, []);

  const scalePoint = (p: { id: string; x: number; y: number }) => {
    const usable = Math.max(250, width);
    const nx = 36 + ((p.x - 48) / 210) * (usable - 104);
    return { ...p, x: Math.round(nx) };
  };

  const primary = scalePoint(ADDIS_HUB);
  const hubs = CRAFT_CITIES.map(scalePoint);

  return (
    <BentoTile
      area="regions"
      title={t("stageshow.bentoRegionsTitle")}
      picture={
        <div
          ref={ref}
          className="eb-picture overflow-hidden"
          role="region"
          aria-label={t("stageshow.bentoRegionsAria")}
        >
          <Stage<BentoBeat>
            width={width}
            height={208}
            initial={BEFORE_BEAT}
            poster={AFTER_BEAT}
            play="once"
            script={script}
            className="enku-stage eb-stage"
          >
            {(s) => (
              <div className="eb-map" data-on={s.on || undefined}>
                <svg width={width} height={208} aria-hidden="true">
                  {hubs.map((hub, idx) => (
                    <g key={hub.id} style={{ ["--i" as string]: idx }}>
                      <path d={arcPath(primary, hub)} className="eb-arc" />
                      <path d={arcPath(primary, hub)} className="eb-arc eb-arc--lit" pathLength={1} />
                    </g>
                  ))}
                </svg>

                <span
                  className="eb-node"
                  data-primary=""
                  style={{ left: primary.x, top: primary.y }}
                >
                  <span className="eb-node__dot" />
                  {primary.id}
                </span>

                {hubs.map((hub, idx) => (
                  <span
                    key={hub.id}
                    className="eb-node"
                    style={{ left: hub.x, top: hub.y, ["--i" as string]: idx }}
                  >
                    <span className="eb-node__dot" />
                    {hub.id}
                  </span>
                ))}
              </div>
            )}
          </Stage>
        </div>
      }
    >
      {t("stageshow.bentoRegionsBody")}
    </BentoTile>
  );
}

/* ---------------- 4. Separate EAT Rank vs Buyer Ratings (2x1 Component Cell) ---------------- */

function FairnessTile() {
  const [ref, width] = usePictureWidth();
  const script = useCallback(async (act: Act<BentoBeat>) => {
    await act.wait(520);
    await act.set({ on: true, settled: true });
  }, []);

  const isCompact = width < 440;

  return (
    <BentoTile
      area="fairness"
      title={t("stageshow.bentoFairTitle")}
      picture={
        <div
          ref={ref}
          className="eb-picture overflow-hidden"
          role="region"
          aria-label={t("stageshow.bentoFairAria")}
        >
          <Stage<BentoBeat>
            width={width}
            height={210}
            initial={BEFORE_BEAT}
            poster={AFTER_BEAT}
            play="once"
            script={script}
            className="enku-stage eb-stage"
          >
            {(s) => (
              <div className="eb-fair-panel">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingBottom: 12,
                    borderBottom: "1px solid var(--ss-line-faint)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      {t("stageshow.bentoFairTrackSales")}
                    </div>
                    {!isCompact && (
                      <Bar w={132} h={6} r={3} tone={2} style={{ marginTop: 6 }} />
                    )}
                  </div>
                  <Badge
                    tone={s.on ? "accent" : "neutral"}
                    icon={<Award size={11} aria-hidden="true" />}
                  >
                    #1 · <Count value={s.on ? 48 : 12} duration={750} />
                  </Badge>
                </div>

                <div
                  style={{
                    display: "flex",
                     justifyContent: "center",
                    margin: "-10px 0",
                    position: "relative",
                    zIndex: 1,
                  }}
                >
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                      padding: "3px 10px",
                      borderRadius: 999,
                      background: "white",
                      color: "var(--muted)",
                      boxShadow: "inset 0 0 0 1px var(--ss-line)",
                    }}
                  >
                    {t("stageshow.bentoFairIndependent")}
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingTop: 14,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      {t("stageshow.bentoFairTrackReviews")}
                    </div>
                    {!isCompact && (
                      <Bar w={108} h={6} r={3} tone={2} style={{ marginTop: 6 }} />
                    )}
                  </div>
                  <Badge
                    tone="warning"
                    icon={
                      <Star
                        size={11}
                        aria-hidden="true"
                        style={{ color: "var(--gold)", fill: "var(--gold)" }}
                      />
                    }
                  >
                    4.9 (38)
                  </Badge>
                </div>
              </div>
            )}
          </Stage>
        </div>
      }
    >
      {t("stageshow.bentoFairBody")}
    </BentoTile>
  );
}

export function CraftTrustBento() {
  return (
    <div className="enku-bento">
      <div className="eb-grid">
        <EscrowTile />
        <VerifiedStatTile />
        <RegionsTile />
        <FairnessTile />
      </div>
    </div>
  );
}
