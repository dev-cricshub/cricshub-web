"use client";

/**
 * Aero Score Bar (Pro): light "aero" panels, 1700×110 at the bottom of the
 * 1920×1080 canvas. Design from Stitch (direction C), wired to live MatchState.
 */
import { TARGET_TAB_H, TargetTab, isChase } from "../TargetTab";
import { useEffect, useRef, useState } from "react";
import { Barlow_Condensed, Commissioner } from "next/font/google";
import { MatchState, PlayerStats, TeamDetails, lastOverBalls } from "../types";
import { dismissalText, getBatTeam, getBowlTeam, oversToBalls, teamBalls } from "../helpers";

const num = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "block",
});
const sans = Commissioner({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "block",
});

const C = {
  ink: "#060A12",
  navy: "#0B111D",
  blue: "#207BBE",
  sky: "#8AC7F2",
  paper: "#EAF0F7",
  gold: "#F5B700",
  goldText: "#B88600",
  red: "#E5484D",
  muted: "rgba(11,17,29,0.56)",
};

/** "Royal Challengers Bangalore" → "RCB", "Titans" → "TIT". */
function shortCode(name: string) {
  const words = (name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2)
    return words
      .map((w) => w[0])
      .join("")
      .slice(0, 4)
      .toUpperCase();
  return (words[0] || "—").slice(0, 3).toUpperCase();
}

/** Balls → "18.3". */
const oversOf = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;

type BallKind = "dot" | "run" | "four" | "six" | "wicket" | "extra";
export function ballKind(b: string): BallKind {
  const v = (b || "").trim();
  if (/^w$/i.test(v) || /^w[^d]/i.test(v) || /wkt|out/i.test(v))
    return "wicket";
  if (/w$/i.test(v)) return "wicket"; // "1W" (run out after a run), "B1+W", "NB+W"
  if (/^(wd|nb|lb|b)/i.test(v)) return "extra";
  if (v === "6") return "six";
  if (v === "4") return "four";
  if (v === "0" || v === "." || v === "•") return "dot";
  return "run";
}

const BALL_STYLE: Record<BallKind, React.CSSProperties> = {
  dot: {
    background: C.paper,
    border: "1.5px solid rgba(11,17,29,0.16)",
    color: "rgba(11,17,29,0.50)",
  },
  run: {
    background: C.paper,
    border: "1.5px solid rgba(11,17,29,0.16)",
    color: C.ink,
  },
  four: {
    background: "rgba(138,199,242,0.35)",
    border: `1.5px solid ${C.blue}`,
    color: C.ink,
  },
  six: {
    background: C.blue,
    border: `1.5px solid ${C.blue}`,
    color: C.paper,
    boxShadow: "0 3px 10px rgba(32,123,190,0.38)",
  },
  wicket: {
    background: C.red,
    border: `1.5px solid ${C.red}`,
    color: C.paper,
    boxShadow: "0 3px 10px rgba(229,72,77,0.38)",
  },
  extra: {
    background: "transparent",
    border: `1.5px dashed ${C.blue}`,
    color: C.blue,
  },
};

function TeamCircle({
  team,
  batting,
}: {
  team: TeamDetails;
  batting: boolean;
}) {
  const base: React.CSSProperties = {
    width: 26,
    height: 26,
    borderRadius: "50%",
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    fontWeight: 800,
    fontSize: 11,
    letterSpacing: "0.04em",
  };
  const look: React.CSSProperties = batting
    ? {
        background: C.blue,
        color: C.paper,
        boxShadow: "0 3px 10px rgba(32,123,190,0.35)",
      }
    : {
        background: "rgba(11,17,29,0.08)",
        border: "1px solid rgba(11,17,29,0.18)",
        color: C.navy,
      };
  if (team.logoUrl && team.logoUrl !== "default") {
    return (
      <div style={{ ...base, ...look, background: "#fff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={team.logoUrl}
          alt=""
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
    );
  }
  return (
    <div className={num.className} style={{ ...base, ...look }}>
      {shortCode(team.name).slice(0, 2)}
    </div>
  );
}

function BatterRow({
  p,
  fallback,
  striker,
}: {
  p: PlayerStats | null | undefined;
  fallback?: string;
  striker: boolean;
}) {
  const name = p?.name ?? fallback;
  if (!name) return <div style={{ height: 36 }} />;
  const runs = p?.runs ?? 0;
  const milestone = runs >= 100 ? "100+" : runs >= 50 ? "50+" : null;
  return (
    <div
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        padding: "5px 12px",
        borderRadius: 10,
        border: striker
          ? "1px solid rgba(32,123,190,0.24)"
          : "1px solid transparent",
        background: striker ? "rgba(32,123,190,0.10)" : "transparent",
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}
      >
        {striker ? (
          <span
            aria-label="On strike"
            style={{
              width: 0,
              height: 0,
              flexShrink: 0,
              borderTop: "5px solid transparent",
              borderBottom: "5px solid transparent",
              borderLeft: `8px solid ${C.blue}`,
            }}
          />
        ) : (
          <span style={{ width: 8, flexShrink: 0 }} />
        )}
        <span
          style={{
            fontSize: 16,
            fontWeight: striker ? 700 : 600,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: striker ? C.ink : "rgba(11,17,29,0.70)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {name}
        </span>
        {milestone && (
          <span
            className={num.className}
            style={{
              flexShrink: 0,
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: "0.06em",
              padding: "1px 6px",
              borderRadius: 5,
              background: C.gold,
              color: C.ink,
            }}
          >
            {milestone}
          </span>
        )}
      </div>
      <div
        className={num.className}
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 6,
          flexShrink: 0,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <span
          key={runs}
          style={{
            fontSize: 26,
            fontWeight: 800,
            lineHeight: 1,
            color: milestone ? C.goldText : C.ink,
            animation: "aeroProTick 0.45s ease-out both",
          }}
        >
          {runs}
        </span>
        <span style={{ fontSize: 16, fontWeight: 600, color: C.muted }}>
          ({p?.ballsFaced ?? 0})
        </span>
      </div>
    </div>
  );
}

// ─── 4 / 6 / wicket moments ────────────────────────────────────────────────
// Like the other overlays: compare each live update with the previous one and
// play an animation when the new ball is a four, a six or a wicket.

export type BurstKind = "four" | "six" | "wicket";
export type Burst = {
  id: number;
  kind: BurstKind;
  name: string;
  line: string;
  detail?: string;
};

const BURST_MS: Record<BurstKind, number> = {
  four: 3000,
  six: 3600,
  wicket: 4300,
};
export const ACCENT: Record<BurstKind, { main: string; light: string; glow: string }> =
  {
    four: { main: "#207BBE", light: "#8AC7F2", glow: "rgba(32,123,190,0.55)" },
    six: { main: "#1E90E8", light: "#BFE3FF", glow: "rgba(95,184,245,0.75)" },
    wicket: { main: "#E5484D", light: "#FF9EA1", glow: "rgba(229,72,77,0.6)" },
  };

/** Every batter we know about, latest figures first (batting orders over the XI lists). */
function battersOf(s: MatchState) {
  const m = new Map<string, PlayerStats>();
  for (const list of [
    s.team1.playingXI,
    s.team2.playingXI,
    s.innings1BattingOrder,
    s.innings2BattingOrder,
  ])
    for (const p of list ?? []) if (p?.playerId) m.set(p.playerId, p);
  return m;
}

function lastBallOf(s: MatchState): string {
  const balls = lastOverBalls(s);
  return balls.length ? balls[balls.length - 1] : "";
}

function detectBurst(
  prev: MatchState,
  curr: MatchState,
): Omit<Burst, "id"> | null {
  const pb = getBatTeam(prev);
  const cb = getBatTeam(curr);
  // New innings, or an undo: nothing to celebrate.
  if (pb.name !== cb.name || prev.firstInnings !== curr.firstInnings)
    return null;
  if (
    cb.score < pb.score ||
    cb.wickets < pb.wickets ||
    teamBalls(cb) < teamBalls(pb)
  )
    return null;

  const newBall =
    teamBalls(cb) > teamBalls(pb) ||
    (curr.currentOverBalls?.length ?? 0) > (prev.currentOverBalls?.length ?? 0);
  const wicketFell = cb.wickets > pb.wickets;
  if (!newBall && !wicketFell) return null;

  const before = battersOf(prev);
  const after = battersOf(curr);
  const last = lastBallOf(curr);

  if (wicketFell || ballKind(last) === "wicket") {
    let out: PlayerStats | undefined;
    for (const [id, p] of after)
      if (p.wicketDetails && !before.get(id)?.wicketDetails) out = p;
    const bowler = curr.currentBowler?.name;
    return out
      ? {
          kind: "wicket",
          name: out.name,
          line: `${out.runs} (${out.ballsFaced})`,
          detail: [
            dismissalText(out),
            // Not for dismissals that have nothing to do with the bowler (retired out, obstructing, ...).
            bowler &&
            !dismissalText(out).includes(bowler) &&
            !/retired|obstruct|twice/i.test(out.wicketDetails?.dismissalType ?? "")
              ? `Bowler ${bowler}`
              : "",
          ]
            .filter(Boolean)
            .join("  ·  "),
        }
      : {
          kind: "wicket",
          name: bowler ? `Bowler ${bowler}` : "Wicket",
          line: `${cb.score}/${cb.wickets}`,
        };
  }

  let kind: BurstKind | null =
    last === "6" ? "six" : last === "4" ? "four" : null;
  // A boundary hit off a no-ball ("NB4" / "NB6") still counts; byes and leg byes never do.
  if (!kind && /^nb/i.test(last)) {
    for (const [id, p] of after) {
      const hit = p.runs - (before.get(id)?.runs ?? 0);
      if (hit === 6) kind = "six";
      else if (hit === 4) kind = "four";
    }
  }
  if (!kind) return null;
  const runs = kind === "six" ? 6 : 4;
  let hitter: PlayerStats | undefined;
  for (const [id, p] of after)
    if (p.runs - (before.get(id)?.runs ?? 0) === runs) hitter = p;
  const name = hitter?.name ?? curr.currentStriker?.name ?? "";
  return {
    kind,
    name,
    line: hitter
      ? `${hitter.runs} (${hitter.ballsFaced})  ·  ${cb.score}/${cb.wickets}`
      : `${cb.score}/${cb.wickets}`,
  };
}

function Stumps({ color }: { color: string }) {
  return (
    <svg width="78" height="96" viewBox="0 0 78 96" fill="none" aria-hidden>
      {[14, 35, 56].map((x) => (
        <rect
          key={x}
          x={x}
          y="22"
          width="8"
          height="70"
          rx="3"
          fill="#EAF0F7"
        />
      ))}
      <rect
        x="10"
        y="14"
        width="26"
        height="6"
        rx="3"
        fill={color}
        style={{
          animation: "aeroProBailL 1s cubic-bezier(0.2,0.8,0.2,1) 0.15s both",
        }}
      />
      <rect
        x="42"
        y="14"
        width="26"
        height="6"
        rx="3"
        fill={color}
        style={{
          animation: "aeroProBailR 1s cubic-bezier(0.2,0.8,0.2,1) 0.15s both",
        }}
      />
    </svg>
  );
}

const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  const r = 90 + (i % 3) * 26;
  return {
    dx: Math.round(Math.cos(a) * r),
    dy: Math.round(Math.sin(a) * r * 0.7),
    d: (i % 4) * 0.06,
  };
});

export function BurstCard({
  b,
  accent = ACCENT,
  bg = "linear-gradient(135deg, rgba(11,17,29,0.96) 0%, rgba(6,10,18,0.96) 100%)",
  font,
  lift = 0,
}: {
  b: Burst;
  /** Other bars can pass their own colours and font. */
  accent?: typeof ACCENT;
  bg?: string;
  font?: string;
  /** Extra height above the bar, to clear the target tab. */
  lift?: number;
}) {
  const c = accent[b.kind];
  const numFont = font ?? num.className;
  const ms = BURST_MS[b.kind];
  const label = b.kind === "four" ? "FOUR" : b.kind === "six" ? "SIX" : "OUT!";
  const big = b.kind === "six";
  return (
    <div
      key={b.id}
      style={{
        position: "absolute",
        left: "50%",
        bottom: `calc(100% + ${16 + lift}px)`,
        display: "flex",
        alignItems: "center",
        gap: 22,
        padding: big ? "18px 34px 18px 18px" : "14px 30px 14px 14px",
        borderRadius: 24,
        background: bg,
        border: `1.5px solid ${c.main}`,
        boxShadow: `0 22px 50px rgba(6,10,18,0.55), 0 0 40px ${c.glow}`,
        overflow: "visible",
        whiteSpace: "nowrap",
        animation: `aeroProBurst ${ms}ms cubic-bezier(0.2,0.8,0.2,1) both`,
      }}
    >
      {/* light sweep across the card */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 24,
          overflow: "hidden",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            width: 140,
            background: `linear-gradient(90deg, transparent, ${b.kind === "wicket" ? "rgba(255,158,161,0.28)" : "rgba(191,227,255,0.30)"}, transparent)`,
            transform: "skewX(-20deg)",
            animation: "aeroProSweep 1.1s ease-out 0.25s both",
          }}
        />
        {b.kind === "four" &&
          [0, 1, 2].map((i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: 0,
                top: 22 + i * 30,
                height: 3,
                width: 120,
                borderRadius: 2,
                background: `linear-gradient(90deg, transparent, ${c.light})`,
                animation: `aeroProLine 0.7s ease-out ${0.15 + i * 0.12}s both`,
              }}
            />
          ))}
      </div>

      {/* big 4 / 6 / stumps */}
      <div
        style={{
          position: "relative",
          width: big ? 128 : 112,
          height: big ? 128 : 112,
          borderRadius: 22,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background:
            b.kind === "wicket"
              ? `linear-gradient(160deg, ${c.main}, #9E1F25)`
              : `linear-gradient(160deg, ${c.light} -40%, ${c.main} 70%)`,
          boxShadow: `0 0 34px ${c.glow}, inset 0 2px 0 rgba(255,255,255,0.35)`,
          animation:
            b.kind === "wicket"
              ? "aeroProSlam 0.55s cubic-bezier(0.2,0.8,0.2,1) 0.1s both"
              : "aeroProGlyph 0.7s cubic-bezier(0.34,1.56,0.64,1) 0.1s both",
        }}
      >
        {b.kind === "wicket" ? (
          <Stumps color={c.light} />
        ) : (
          <span
            className={numFont}
            style={{
              fontSize: big ? 112 : 96,
              fontWeight: 800,
              lineHeight: 1,
              color: "#fff",
              textShadow: `0 4px 18px ${c.glow}`,
            }}
          >
            {b.kind === "six" ? "6" : "4"}
          </span>
        )}
        {b.kind === "six" &&
          SPARKS.map((s, i) => (
            <span
              key={i}
              style={
                {
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: i % 2 ? 6 : 9,
                  height: i % 2 ? 6 : 9,
                  marginLeft: -4,
                  marginTop: -4,
                  borderRadius: "50%",
                  background: i % 3 ? c.light : "#FFFFFF",
                  boxShadow: `0 0 10px ${c.light}`,
                  "--dx": `${s.dx}px`,
                  "--dy": `${s.dy}px`,
                  animation: `aeroProSpark 1.1s ease-out ${0.3 + s.d}s both`,
                } as React.CSSProperties
              }
            />
          ))}
      </div>

      {/* text */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 4,
          animation: "aeroProText 0.5s ease-out 0.3s both",
        }}
      >
        <span
          className={numFont}
          style={{
            fontSize: big ? 66 : 58,
            fontWeight: 800,
            lineHeight: 0.95,
            letterSpacing: "0.04em",
            color: c.light,
          }}
        >
          {label}
        </span>
        {b.name && (
          <span
            style={{
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "#EAF0F7",
            }}
          >
            {b.name}
          </span>
        )}
        <span
          className={numFont}
          style={{
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: "0.04em",
            color: "#8AC7F2",
          }}
        >
          {b.line}
        </span>
        {b.detail && (
          <span
            style={{
              fontSize: 15,
              fontWeight: 600,
              color: "rgba(234,240,247,0.72)",
            }}
          >
            {b.detail}
          </span>
        )}
      </div>
    </div>
  );
}

export const AERO_PRO_CSS = `
@keyframes aeroProIn { from { opacity: 0; transform: translate(-50%, 40px); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes aeroProTick { 0% { opacity: .2; transform: translateY(6px); } 100% { opacity: 1; transform: translateY(0); } }
@keyframes aeroProBall { 0% { opacity: 0; transform: scale(.3); } 100% { opacity: 1; transform: scale(1); } }
@keyframes aeroProPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .45; transform: scale(1.5); } }
@keyframes aeroProBurst {
  0%   { opacity: 0; transform: translate(-50%, 50px) scale(.6); }
  12%  { opacity: 1; transform: translate(-50%, -8px) scale(1.05); }
  20%  { transform: translate(-50%, 0) scale(1); }
  84%  { opacity: 1; transform: translate(-50%, 0) scale(1); }
  100% { opacity: 0; transform: translate(-50%, 46px) scale(.82); }
}
@keyframes aeroProGlyph { 0% { transform: scale(.2) rotate(-18deg); } 100% { transform: scale(1) rotate(0); } }
@keyframes aeroProSlam { 0% { transform: scale(2.2); opacity: 0; } 60% { transform: scale(.94); opacity: 1; } 100% { transform: scale(1); } }
@keyframes aeroProText { from { opacity: 0; transform: translateX(-14px); } to { opacity: 1; transform: translateX(0); } }
@keyframes aeroProSweep { from { left: -160px; } to { left: 110%; } }
@keyframes aeroProLine { from { transform: translateX(-140px); opacity: 0; } 40% { opacity: 1; } to { transform: translateX(520px); opacity: 0; } }
@keyframes aeroProSpark { 0% { transform: translate(0, 0) scale(.4); opacity: 0; } 15% { opacity: 1; } 100% { transform: translate(var(--dx), var(--dy)) scale(1); opacity: 0; } }
@keyframes aeroProBailL { from { transform: translate(0, 0) rotate(0); opacity: 1; } to { transform: translate(-20px, -30px) rotate(-70deg); opacity: .9; } }
@keyframes aeroProBailR { from { transform: translate(0, 0) rotate(0); opacity: 1; } to { transform: translate(22px, -26px) rotate(80deg); opacity: .9; } }
@keyframes aeroProStreak { from { left: -320px; opacity: 0; } 15% { opacity: 1; } to { left: 1760px; opacity: 0; } }
@keyframes aeroProFlash { 0% { opacity: 0; } 15% { opacity: 1; } 100% { opacity: 0; } }
`;

/** Watches live updates and returns the 4 / 6 / wicket moment to show, if any. */
export function useBallBurst(state: MatchState): Burst | null {
  const prevRef = useRef<MatchState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [burst, setBurst] = useState<Burst | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = state;
    if (!prev || prev === state) return;
    const ev = detectBurst(prev, state);
    if (!ev) return;
    const id = Date.now();
    setBurst({ ...ev, id });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () => setBurst((b) => (b?.id === id ? null : b)),
      BURST_MS[ev.kind],
    );
  }, [state]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return burst;
}

export function AeroProScoreBar({ state }: { state: MatchState }) {
  const burst = useBallBurst(state);
  const accent = burst ? ACCENT[burst.kind] : null;

  const bat = getBatTeam(state);
  const bowl = getBowlTeam(state);
  const balls = teamBalls(bat);
  const crr = balls > 0 ? ((bat.score * 6) / balls).toFixed(2) : "0.00";

  const chasing = !state.firstInnings;
  const target = bowl.score + 1;
  const need = Math.max(0, target - bat.score);
  const ballsLeft = Math.max(0, (state.totalOvers || 0) * 6 - balls);

  const isBatTeam1 = bat.name === state.team1.name;
  const batOrder = isBatTeam1
    ? state.innings1BattingOrder
    : state.innings2BattingOrder;
  const bowlOrder =
    bowl.name === state.team1.name
      ? state.team1BowlingOrder
      : state.team2BowlingOrder;
  const find = (
    list: PlayerStats[] | undefined,
    xi: PlayerStats[],
    id?: string,
  ) =>
    id
      ? list?.find((p) => p.playerId === id) ||
        xi.find((p) => p.playerId === id)
      : null;

  const striker = find(batOrder, bat.playingXI, state.currentStriker?.playerId);
  const nonStriker = find(
    batOrder,
    bat.playingXI,
    state.currentNonStriker?.playerId,
  );
  const bowler = find(bowlOrder, bowl.playingXI, state.currentBowler?.playerId);

  const overBalls: string[] =
    lastOverBalls(state);
  // Wides and no-balls can stretch an over: keep the latest 8 so the row never overflows.
  const shown = overBalls.slice(-8);
  const small = shown.length > 6;

  const bowlerBalls = bowler
    ? bowler.ballsBowled > 0
      ? bowler.ballsBowled
      : oversToBalls(bowler.overs)
    : 0;

  const zoneLine: React.CSSProperties = {
    position: "absolute",
    left: 0,
    top: 18,
    bottom: 18,
    width: 1,
    background: "rgba(11,17,29,0.12)",
  };

  return (
    <div
      className={sans.className}
      style={{
        position: "absolute",
        left: "50%",
        // Low enough that the branding layer's sponsor and social handle (115px up) stay clear,
        // and above that layer (z-index 100) so its corner vignette doesn't grey the light panels.
        bottom: 16,
        zIndex: 101,
        width: 1700,
        height: 110,
        animation: "aeroProIn 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both",
      }}
    >
      <style>{AERO_PRO_CSS}</style>
      <TargetTab state={state} target={target} floating bg={C.navy} border={`1.5px solid rgba(255,255,255,0.25)`} labelColor={C.sky} color={C.paper} />
      {burst && <BurstCard key={burst.id} b={burst} lift={isChase(state) ? TARGET_TAB_H : 0} />}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "grid",
          gridTemplateColumns: "455px 455px 600px 190px",
          alignItems: "center",
          borderRadius: 20,
          background:
            "linear-gradient(180deg, rgba(246,250,255,0.96) 0%, rgba(234,240,247,0.92) 100%)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          border: "1.5px solid rgba(255,255,255,0.95)",
          boxShadow:
            "0 18px 40px rgba(6,10,18,0.45), 0 2px 6px rgba(6,10,18,0.22), inset 0 2px 0 rgba(255,255,255,1)",
          overflow: "hidden",
          color: C.ink,
          WebkitFontSmoothing: "antialiased",
        }}
      >
        {/* event light streak + edge flash across the bar */}
        {burst && accent && (
          <div
            key={`fx-${burst.id}`}
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 2,
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 20,
                boxShadow: `inset 0 0 0 3px ${accent.main}, inset 0 0 40px ${accent.glow}`,
                background:
                  burst.kind === "wicket"
                    ? "rgba(229,72,77,0.10)"
                    : "transparent",
                animation: `aeroProFlash ${burst.kind === "wicket" ? 1400 : 1100}ms ease-out both`,
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                width: 300,
                background: `linear-gradient(90deg, transparent, ${accent.glow}, rgba(255,255,255,0.85), ${accent.glow}, transparent)`,
                transform: "skewX(-22deg)",
                mixBlendMode: "screen",
                animation: `aeroProStreak 0.9s ease-out ${burst.kind === "six" ? "0s 2" : "0s 1"} both`,
              }}
            />
          </div>
        )}
        {/* Teams & score */}
        <div
          style={{
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
            padding: "0 22px 0 20px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              minWidth: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <TeamCircle team={bat} batting />
              <span
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                }}
              >
                {shortCode(bat.name)}
              </span>
              <span
                aria-label="Batting"
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: C.blue,
                  animation: "aeroProPulse 1.6s ease-in-out infinite",
                }}
              />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <TeamCircle team={bowl} batting={false} />
              <span
                style={{
                  fontSize: 15,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  color: "rgba(11,17,29,0.50)",
                }}
              >
                {shortCode(bowl.name)}
              </span>
              {chasing && (
                <span
                  className={num.className}
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                    color: C.blue,
                  }}
                >
                  TGT {target}
                </span>
              )}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              padding: "10px 18px",
              borderRadius: 14,
              background: "linear-gradient(135deg, #060A12 0%, #0B111D 100%)",
              color: C.paper,
              boxShadow: "0 6px 16px rgba(6,10,18,0.22)",
              flexShrink: 0,
            }}
          >
            <div
              key={`${bat.score}-${bat.wickets}`}
              className={num.className}
              style={{
                fontSize: 52,
                fontWeight: 800,
                lineHeight: 0.92,
                fontVariantNumeric: "tabular-nums",
                animation: "aeroProTick 0.45s ease-out both",
              }}
            >
              {bat.score}/{bat.wickets}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <div
                className={num.className}
                style={{
                  fontSize: 22,
                  fontWeight: 700,
                  lineHeight: 1,
                  color: C.sky,
                }}
              >
                {oversOf(balls)}
                <span
                  className={sans.className}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: "0.10em",
                    color: "rgba(234,240,247,0.68)",
                    marginLeft: 4,
                  }}
                >
                  OV
                </span>
              </div>
              {state.superOverPending ? (
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: C.sky,
                    whiteSpace: "nowrap",
                  }}
                >
                  MATCH TIED
                </div>
              ) : chasing && !state.matchComplete ? (
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: "rgba(234,240,247,0.85)",
                    whiteSpace: "nowrap",
                  }}
                >
                  NEED
                  <span
                    className={num.className}
                    style={{
                      color: C.sky,
                      fontSize: 16,
                      fontWeight: 700,
                      margin: "0 3px",
                    }}
                  >
                    {need}
                  </span>
                  OFF
                  <span
                    className={num.className}
                    style={{
                      color: C.sky,
                      fontSize: 16,
                      fontWeight: 700,
                      marginLeft: 3,
                    }}
                  >
                    {ballsLeft}
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: "rgba(234,240,247,0.85)",
                  }}
                >
                  CRR
                  <span
                    className={num.className}
                    style={{
                      color: C.sky,
                      fontSize: 16,
                      fontWeight: 700,
                      marginLeft: 3,
                    }}
                  >
                    {crr}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Batters */}
        <div
          style={{
            height: "100%",
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 7,
            padding: "0 24px",
            minWidth: 0,
          }}
        >
          <span style={zoneLine} />
          <BatterRow
            p={striker}
            fallback={state.currentStriker?.name}
            striker
          />
          <BatterRow
            p={nonStriker}
            fallback={state.currentNonStriker?.name}
            striker={false}
          />
        </div>

        {/* Bowler & this over */}
        <div
          style={{
            height: "100%",
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 10,
            padding: "0 26px",
            minWidth: 0,
          }}
        >
          <span style={zoneLine} />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.12em",
                  padding: "2px 8px",
                  borderRadius: 6,
                  background: C.navy,
                  color: C.sky,
                  flexShrink: 0,
                }}
              >
                BOWL
              </span>
              <span
                style={{
                  fontSize: 16,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {bowler?.name ?? state.currentBowler?.name ?? "—"}
              </span>
            </div>
            {bowler && (
              <div
                className={num.className}
                style={{
                  fontSize: 23,
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  color: C.navy,
                  flexShrink: 0,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {bowler.wicketsTaken}-{bowler.runsConceded}
                <span
                  style={{
                    fontSize: 17,
                    fontWeight: 600,
                    color: C.muted,
                    marginLeft: 6,
                  }}
                >
                  ({oversOf(bowlerBalls)})
                </span>
              </div>
            )}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.12em",
                color: C.muted,
                whiteSpace: "nowrap",
              }}
            >
              THIS OVER
            </span>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: small ? 7 : 10,
              }}
            >
              {shown.length === 0 && (
                <span style={{ fontSize: 12, color: C.muted }}>—</span>
              )}
              {shown.map((b, i) => {
                const kind = ballKind(b);
                const label = kind === "dot" ? "•" : b;
                const size = small ? 28 : 32;
                return (
                  <span
                    key={`${overBalls.length - shown.length + i}-${b}`}
                    className={num.className}
                    title={b}
                    style={{
                      width: size,
                      height: size,
                      borderRadius: "50%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 700,
                      fontSize:
                        kind === "dot"
                          ? 18
                          : label.length > 2
                            ? 11
                            : label.length > 1
                              ? 13
                              : 16,
                      boxShadow: "0 2px 4px rgba(6,10,18,0.08)",
                      ...BALL_STYLE[kind],
                      animation:
                        i === shown.length - 1
                          ? "aeroProBall 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both"
                          : undefined,
                    }}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* CricsHub brand */}
        <div
          style={{
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 20px",
            background: "linear-gradient(135deg, #0B111D 0%, #060A12 100%)",
            color: C.paper,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden
            >
              <rect
                x="1.5"
                y="1.5"
                width="25"
                height="25"
                rx="8"
                fill="#207BBE"
                stroke="#8AC7F2"
                strokeWidth="1.5"
              />
              <path
                d="M9 8V20M14 7V20M19 8V20"
                stroke="#EAF0F7"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M8 8.5H20"
                stroke="#8AC7F2"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle
                cx="20.5"
                cy="18.5"
                r="3"
                fill="#060A12"
                stroke="#EAF0F7"
                strokeWidth="1.2"
              />
            </svg>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                lineHeight: 1,
              }}
            >
              <div
                className={num.className}
                style={{
                  fontSize: 24,
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                }}
              >
                Crics<span style={{ color: C.sky }}>Hub</span>
              </div>
              <div
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: "0.18em",
                  color: C.sky,
                  opacity: 0.85,
                  marginTop: 2,
                }}
              >
                BROADCAST
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
