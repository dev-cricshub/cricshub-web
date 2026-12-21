"use client";

/**
 * Chevron Score Bar: full-width broadcast strip (red batting wing, white
 * batters panel, purple score hub, white bowler panel, blue bowling wing).
 * 1880×92 at the bottom of the 1920×1080 canvas, wired to live MatchState,
 * with the same 4 / 6 / wicket moments as the Aero Pro bar.
 */
import { TARGET_TAB_H, TargetTab, isChase } from "../TargetTab";
import { Montserrat } from "next/font/google";
import { MatchState, PlayerStats, lastOverBalls } from "../types";
import { getBatTeam, getBowlTeam, teamBalls } from "../helpers";
import { ACCENT, AERO_PRO_CSS, BurstCard, ballKind, useBallBurst } from "./AeroProScoreBar";

const font = Montserrat({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  display: "block",
});

const W = 1880;
const H = 92;

const C = {
  red: "#FD0000",
  white: "#FFFFFF",
  hub: "#2D056D",
  hubLow: "#36106F",
  pink: "#FF0AA5",
  pinkDeep: "#E2068F",
  sky: "#06BFFF",
  cyan: "#1F95BA",
  ink: "#16112A",
  name: "#4E4860",
  runs: "#2B2840",
  balls: "#7A7488",
  tossText: "#EDE6FA",
};

const CHEVRON_ACCENT: typeof ACCENT = {
  four: { main: C.pink, light: "#FF8FD3", glow: "rgba(255,10,165,0.55)" },
  six: { main: C.sky, light: "#9BE6FF", glow: "rgba(6,191,255,0.65)" },
  wicket: { main: C.red, light: "#FF8A8A", glow: "rgba(253,0,0,0.55)" },
};

/** "NASU XI" → "NAS", "OM SAI BABA" → "OM". */
function shortCode(name: string) {
  const first = (name || "").trim().split(/\s+/)[0] || "—";
  return first.slice(0, 3).toUpperCase();
}

/** Initials, for when both first words give the same code: "Test Titans" → "TT", "Test Strikers" → "TS". */
function initials(name: string) {
  const words = (name || "").trim().split(/\s+/).filter(Boolean);
  return words.length > 1 ? words.map((w) => w[0]).join("").slice(0, 3).toUpperCase() : shortCode(name);
}

/** Codes for the two sides that never read "TES v TES". */
function teamCodes(a: string, b: string): [string, string] {
  const ca = shortCode(a);
  const cb = shortCode(b);
  if (ca !== cb) return [ca, cb];
  const ia = initials(a);
  const ib = initials(b);
  return ia !== ib ? [ia, ib] : [(a || "").trim().slice(0, 3).toUpperCase(), (b || "").trim().slice(-3).toUpperCase()];
}

/** 48 balls of 15 → "8(15)", 51 → "8.3(15)". */
function oversText(balls: number, total: number) {
  const o = Math.floor(balls / 6);
  const b = balls % 6;
  return `${b ? `${o}.${b}` : o}${total ? `(${total})` : ""}`;
}

/** Saw-tooth of three purple triangles, pointing right (or left). */
function Teeth({ x, dir }: { x: number; dir: "right" | "left" }) {
  const w = 17;
  const t = H / 3;
  const pts =
    dir === "right"
      ? [0, 0, w, t / 2, 0, t, w, t * 1.5, 0, 2 * t, w, t * 2.5, 0, H]
      : [w, 0, 0, t / 2, w, t, 0, t * 1.5, w, 2 * t, 0, t * 2.5, w, H];
  let poly = "";
  for (let i = 0; i < pts.length; i += 2) poly += `${pts[i]},${pts[i + 1]} `;
  return (
    <svg
      width={w}
      height={H}
      viewBox={`0 0 ${w} ${H}`}
      style={{ position: "absolute", left: x, top: 0, zIndex: 1 }}
      aria-hidden
    >
      <polygon points={poly} fill={C.hub} />
    </svg>
  );
}

function BatterLine({
  p,
  fallback,
  striker,
  top,
}: {
  p: PlayerStats | null | undefined;
  fallback?: string;
  striker: boolean;
  top: number;
}) {
  const name = p?.name ?? fallback;
  if (!name) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 229,
        width: 316,
        top,
        height: 30,
        display: "flex",
        alignItems: "center",
      }}
    >
      <span style={{ width: 32, flexShrink: 0, display: "flex" }}>
        {striker && (
          <span
            aria-label="On strike"
            style={{
              width: 0,
              height: 0,
              borderTop: "8px solid transparent",
              borderBottom: "8px solid transparent",
              borderLeft: `12px solid ${C.pinkDeep}`,
            }}
          />
        )}
      </span>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          fontSize: 21,
          fontWeight: 600,
          color: C.name,
          textTransform: "uppercase",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {name}
      </span>
      <span
        style={{
          flexShrink: 0,
          display: "flex",
          alignItems: "baseline",
          gap: 5,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <span
          key={p?.runs ?? 0}
          style={{
            fontSize: 28,
            fontWeight: 700,
            color: C.runs,
            animation: "aeroProTick 0.45s ease-out both",
          }}
        >
          {p?.runs ?? 0}
        </span>
        <span style={{ fontSize: 14, fontWeight: 600, color: C.balls, minWidth: 18 }}>
          {p?.ballsFaced ?? 0}
        </span>
      </span>
    </div>
  );
}

const BALL_BG: Record<ReturnType<typeof ballKind>, string> = {
  dot: C.hub,
  run: C.hub,
  four: C.pinkDeep,
  six: C.cyan,
  wicket: C.red,
  extra: "#5B3A9A",
};

export function ChevronScoreBar({ state }: { state: MatchState }) {
  const burst = useBallBurst(state);
  const accent = burst ? CHEVRON_ACCENT[burst.kind] : null;

  const bat = getBatTeam(state);
  const bowl = getBowlTeam(state);
  const balls = teamBalls(bat);

  const batOrder =
    bat.name === state.team1.name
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

  // Line under the score: toss in the first innings, the chase in the second, result at the end.
  let info = "";
  if (state.matchComplete && state.winner) {
    info = `${state.winner} won${state.winBy ? ` by ${state.winBy.replace(/^(won\s+)?by\s+/i, "")}` : ""}`;
  } else if (state.superOverPending) {
    info = "Match tied · super over next";
  } else if (!state.firstInnings) {
    const need = Math.max(0, bowl.score + 1 - bat.score);
    const left = Math.max(0, (state.totalOvers || 0) * 6 - balls);
    info = `${bat.name} need ${need} run${need === 1 ? "" : "s"} from ${left} ball${left === 1 ? "" : "s"}`;
  } else if (state.tossWinner) {
    const opted = /bowl|field/i.test(state.choice || "") ? "bowl" : "bat";
    info = `${state.tossWinner} won the toss and opted to ${opted}`;
  }

  const overBalls: string[] =
    lastOverBalls(state);
  // Wides and no-balls can stretch an over: keep the latest 8 so the row fits.
  const shown = overBalls.slice(-8);

  const hubL = 569;
  const hubW = 622;
  const tip = 36;

  return (
    <div
      className={font.className}
      style={{
        position: "absolute",
        left: "50%",
        // Clear of the branding layer's sponsor/handle (115px up) and above its vignette (z 100).
        bottom: 16,
        zIndex: 101,
        width: W,
        height: H,
        animation: "aeroProIn 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both",
        WebkitFontSmoothing: "antialiased",
      }}
    >
      <style>{AERO_PRO_CSS + CHEVRON_CSS}</style>
      <TargetTab state={state} target={bowl.score + 1} bg={C.hub} labelColor={C.tossText} color={C.white} />
      {burst && (
        <BurstCard
          lift={isChase(state) ? TARGET_TAB_H : 0}
          key={burst.id}
          b={burst}
          accent={CHEVRON_ACCENT}
          bg={`linear-gradient(135deg, ${C.hub} 0%, #1C0347 100%)`}
          font={font.className}
        />
      )}

      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          background: C.white,
          boxShadow: "0 8px 22px rgba(0,0,0,0.35)",
          overflow: "hidden",
        }}
      >
        {/* Batting team wing */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 206,
            height: H,
            background: C.red,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 12px",
            textAlign: "center",
            color: C.white,
            fontSize: bat.name.length > 14 ? 19 : 24,
            fontWeight: 800,
            lineHeight: 1.05,
            textTransform: "uppercase",
          }}
        >
          {bat.name}
        </div>
        <Teeth x={206} dir="right" />

        {/* Batters */}
        <BatterLine
          p={striker}
          fallback={state.currentStriker?.name}
          striker
          top={11}
        />
        <BatterLine
          p={nonStriker}
          fallback={state.currentNonStriker?.name}
          striker={false}
          top={57}
        />

        {/* Score hub */}
        <div
          style={{
            position: "absolute",
            left: hubL,
            top: 0,
            width: hubW,
            height: H,
            background: `linear-gradient(180deg, ${C.hub} 0%, ${C.hubLow} 100%)`,
            clipPath: `polygon(${tip}px 0, ${hubW - tip}px 0, ${hubW}px 50%, ${hubW - tip}px 100%, ${tip}px 100%, 0 50%)`,
            color: C.white,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: tip + 6,
              top: 4,
              height: 44,
              display: "flex",
              alignItems: "baseline",
              gap: 6,
              lineHeight: "44px",
            }}
          >
            <span style={{ fontSize: 23, fontWeight: 800 }}>
              {teamCodes(bowl.name, bat.name)[0]}
            </span>
            <span style={{ fontSize: 14, fontWeight: 700 }}>v</span>
            <span style={{ fontSize: 38, fontWeight: 700 }}>
              {teamCodes(bowl.name, bat.name)[1]}
            </span>
          </div>

          <div
            key={`${bat.score}-${bat.wickets}`}
            style={{
              position: "absolute",
              left: 259,
              top: 0,
              width: 165,
              height: 47,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: `linear-gradient(90deg, ${C.pink} 0%, ${C.pinkDeep} 100%)`,
              clipPath:
                "polygon(15px 0, calc(100% - 15px) 0, 100% 50%, calc(100% - 15px) 100%, 15px 100%, 0 50%)",
              fontSize: 39,
              fontWeight: 800,
              fontVariantNumeric: "tabular-nums",
              animation: "chevScore 0.5s ease-out both",
            }}
          >
            {bat.score}-{bat.wickets}
          </div>

          <div
            style={{
              position: "absolute",
              right: tip + 20,
              top: 4,
              height: 44,
              lineHeight: "44px",
              fontSize: 31,
              fontWeight: 600,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {oversText(balls, state.totalOvers)}
          </div>

          <div
            style={{
              position: "absolute",
              left: tip,
              right: tip,
              top: 58,
              height: 26,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: info.length > 52 ? 14 : 17,
              fontWeight: 700,
              letterSpacing: "-0.01em",
              color: C.tossText,
              textTransform: "uppercase",
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            {info}
          </div>
        </div>

        {/* Bowler */}
        <div
          style={{
            position: "absolute",
            left: 1188,
            top: 9,
            width: 450,
            height: 34,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <span
            style={{
              minWidth: 0,
              fontSize: 21,
              fontWeight: 600,
              color: C.name,
              textTransform: "uppercase",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {bowler?.name ?? state.currentBowler?.name ?? ""}
          </span>
          {bowler && (
            <span
              style={{
                flexShrink: 0,
                fontSize: 26,
                fontWeight: 800,
                color: C.ink,
                fontVariantNumeric: "tabular-nums",
                whiteSpace: "pre",
              }}
            >
              {`${bowler.wicketsTaken} - ${bowler.runsConceded}`}
            </span>
          )}
        </div>

        {/* This over */}
        <div
          style={{
            position: "absolute",
            left: 1186,
            top: 50,
            height: 42,
            display: "flex",
            alignItems: "center",
            gap: shown.length > 6 ? 4 : 9,
          }}
        >
          {shown.map((b, i) => {
            const kind = ballKind(b);
            const label = kind === "dot" ? "0" : b;
            return (
              <span
                key={`${overBalls.length - shown.length + i}-${b}`}
                title={b}
                style={{
                  width: shown.length > 6 ? 38 : 42,
                  height: shown.length > 6 ? 38 : 42,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: BALL_BG[kind],
                  color: C.white,
                  fontWeight: 700,
                  fontSize: label.length > 2 ? 12 : label.length > 1 ? 16 : 23,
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

        {/* Bowling team wing */}
        <Teeth x={1660} dir="left" />
        <div
          style={{
            position: "absolute",
            left: 1677,
            top: 0,
            right: 0,
            height: H,
            background: C.sky,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 28px",
            textAlign: "center",
            color: "#0A0A12",
            fontSize: bowl.name.length > 16 ? 18 : 24,
            fontWeight: 800,
            lineHeight: 1.1,
            textTransform: "uppercase",
          }}
        >
          {bowl.name}
        </div>

        {/* 4 / 6 / wicket: edge flash + light streak over the bar */}
        {burst && accent && (
          <div
            key={`fx-${burst.id}`}
            style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 3 }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                boxShadow: `inset 0 0 0 3px ${accent.main}, inset 0 0 36px ${accent.glow}`,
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
                animation: `chevStreak 0.9s ease-out 0s ${burst.kind === "six" ? 2 : 1} both`,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

const CHEVRON_CSS = `
@keyframes chevScore { 0% { filter: brightness(1.6); transform: scale(1.08); } 100% { filter: brightness(1); transform: scale(1); } }
@keyframes chevStreak { from { left: -320px; opacity: 0; } 15% { opacity: 1; } to { left: ${W + 40}px; opacity: 0; } }
`;
