"use client";

import { createContext, useContext } from "react";
import { Open_Sans } from "next/font/google";
import { MatchInfo, MatchState, OverBall, PlayerStats, TeamDetails } from "../types";
import { getBatTeam, getBowlTeam, teamBalls } from "../helpers";
import { ballsBowled, battingRows, bowlingRows } from "../world/shared";

export const sans = Open_Sans({ subsets: ["latin"], display: "block" });

/** Matches have no team colours of their own: the first team is always cyan, the second always yellow. */
export interface Tone {
  bg: string;
  light: string;
  fg: string;
  ray: string;
  /** The colour as large text on a dark panel. */
  text: string;
}
const CYAN: Tone = { bg: "#0088C4", light: "#4FC0EC", fg: "#FFFFFF", ray: "#1B9BD1", text: "#19B1EE" };
const YELLOW: Tone = { bg: "#D6B60F", light: "#F5E071", fg: "#1D1804", ray: "#DCC22A", text: "#F0CF1B" };
export const toneOf = (s: MatchState, team: TeamDetails) => (team.name === s.team1.name ? CYAN : YELLOW);

export const GREY = "linear-gradient(180deg,#3A3A3C 0%,#1F1F21 100%)";
export const CREASE = "linear-gradient(90deg,#27BDF2 0%,#3F8FEF 45%,#5C5FE6 100%)";
export const cut: React.CSSProperties = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
export const centre: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center" };

/** Font size that keeps a text of any length inside a box that holds `chars` letters at `size`. */
export const fit = (text: string, size: number, chars: number, min = 0.55) => size * Math.max(min, Math.min(1, chars / Math.max(1, text.length)));

/** True while the graphic is on its way out, so that every part can play its exit. */
export const Leaving = createContext(false);
export function useMotion(enter: string, exit: string): React.CSSProperties {
  return { animation: useContext(Leaving) ? `${exit} forwards` : `${enter} backwards` };
}

/** Burst of spikes around (cx, cy), wide at the outside and fading towards the middle. Angles in degrees. */
export function Rays({ w, h, cx, cy, rx, ry, angles, color }: { w: number; h: number; cx: number; cy: number; rx: number; ry: number; angles: number[]; color: string }) {
  const at = (deg: number, k: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(cx + Math.cos(a) * rx * k).toFixed(1)},${(cy + Math.sin(a) * ry * k).toFixed(1)}`;
  };
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", left: 0, top: 0 }} aria-hidden>
      {angles.map((d, i) => {
        const half = 3.4 + (i % 3) * 1.3;
        const inner = 0.52 + (i % 2) * 0.14;
        return (
          <g key={d} style={{ transformOrigin: `${cx}px ${cy}px`, animation: `ipl3dRay 0.6s ease-out ${0.35 + i * 0.04}s backwards` }}>
            <polygon points={`${at(d - 1, inner)} ${at(d - half, 1.15)} ${at(d + half, 1.15)} ${at(d + 1, inner)}`} fill={color} opacity={i % 2 ? 0.95 : 0.7} />
          </g>
        );
      })}
    </svg>
  );
}
export const LEFT_RAYS = [122, 137, 151, 165, 180, 195, 209, 223, 238];
export const RIGHT_RAYS = LEFT_RAYS.map((d) => 180 - d);

/** Black strip with a burst at both ends. */
export function RayHeader({ w, h, left, right, children, style }: { w: number; h: number; left: string; right: string; children: React.ReactNode; style?: React.CSSProperties }) {
  const rx = Math.min(w * 0.17, 190);
  return (
    <div style={{ position: "relative", width: w, height: h, background: "#000", overflow: "hidden", ...style }}>
      <Rays w={w} h={h} cx={rx * 1.05} cy={h / 2} rx={rx} ry={h * 0.62} angles={LEFT_RAYS} color={left} />
      <Rays w={w} h={h} cx={w - rx * 1.05} cy={h / 2} rx={rx} ry={h * 0.62} angles={RIGHT_RAYS} color={right} />
      <i style={{ position: "absolute", inset: 0, border: "6px solid #000" }} />
      <div style={{ ...centre, position: "absolute", inset: `0 ${rx * 0.95}px`, textAlign: "center", color: "#FFF", fontWeight: 800, textTransform: "uppercase", lineHeight: 1.1 }}>{children}</div>
    </div>
  );
}

/** Black block with the team name in a full burst, for the lower thirds. */
export function TeamBlock({ team, tone, w, h }: { team: TeamDetails; tone: Tone; w: number; h: number }) {
  return (
    <div style={{ position: "relative", width: w, height: h, flexShrink: 0, background: "#000", overflow: "hidden" }}>
      <Rays w={w} h={h} cx={w / 2} cy={h / 2} rx={w * 0.52} ry={h * 0.66} angles={[...LEFT_RAYS, ...RIGHT_RAYS]} color={tone.ray} />
      <TeamName name={team.name} size={34} style={{ position: "absolute", inset: `0 ${w * 0.17}px` }} />
    </div>
  );
}

/** Team name on up to three lines. */
export function TeamName({ name, size, style }: { name: string; size: number; style?: React.CSSProperties }) {
  const word = Math.max(...name.split(/\s+/).map((v) => v.length));
  const px = Math.min(fit(name, size, 14, 0.62), fit("x".repeat(word), size, 8, 0.42));
  return (
    <div style={{ ...centre, ...style }}>
      <span style={{ color: "#FFF", fontWeight: 800, fontSize: px, lineHeight: 1.12, textAlign: "center", textTransform: "uppercase", textShadow: "0 0 8px #000, 0 0 8px #000", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
        {name}
      </span>
    </div>
  );
}

/** "TOURNAMENT - STAGE", or the fixture when the match is not part of a tournament. */
export function eventLine(s: MatchState, info: MatchInfo) {
  return [info.tournamentName, info.stage?.replace(/_/g, " ")].filter(Boolean).join(" - ") || `${s.team1.name} v ${s.team2.name}`;
}

// ── Figures that only the ball-by-ball history can give ──

const legal = (b: OverBall) => !b.wide && !b.noBall;
const total = (b: OverBall) => (b.runs ?? 0) + (b.wide || b.noBall ? 1 : 0);
const isOut = (b: OverBall) => !!b.wicket && !/retired\s*hurt/i.test(b.wicketType ?? "");

/** Every ball of a team's innings, or null when the history does not add up to the overs on the scorecard. */
export function inningsBalls(s: MatchState, team: TeamDetails): OverBall[] | null {
  const first = (s.battingFirst?.name ?? s.team1.name) === team.name;
  const inPlay = first === s.firstInnings;
  const now = s.currentOver ?? [];
  const done = ((first ? s.innings1Overs : s.innings2Overs) ?? []).flat();
  const tries = [inPlay ? [...done, ...now] : done, done];
  // An innings that ends in the middle of an over leaves that over in the match history only.
  if (first && !inPlay && s.ballHistory) {
    const second = (s.innings2Overs ?? []).flat().length + now.length;
    tries.push(s.ballHistory.slice(0, s.ballHistory.length - second));
  }
  const want = teamBalls(team);
  return tries.find((l) => l.filter(legal).length === want) ?? null;
}

export function fallOfWickets(balls: OverBall[]) {
  let score = 0;
  const list: { score: number; wickets: number; playerId?: string | null }[] = [];
  for (const b of balls) {
    score += total(b);
    if (isOut(b)) list.push({ score, wickets: list.length + 1, playerId: b.outerId ?? b.previousStrikerId });
  }
  return list;
}

/** Runs and balls since the last wicket. */
export function partnership(balls: OverBall[]) {
  const since = balls.slice(balls.findLastIndex(isOut) + 1);
  return { runs: since.reduce((n, b) => n + total(b), 0), balls: since.filter((b) => !b.wide).length };
}

export const dotsFaced = (balls: OverBall[], id: string) => balls.filter((b) => b.previousStrikerId === id && !b.wide && !b.runs).length;
export const dotsBowled = (balls: OverBall[], id: string) => balls.filter((b) => b.previousBowlerId === id && total(b) === 0).length;

/** The batters at the crease and the bowler, with zeroes for anyone who has not faced or bowled yet. */
export function current(s: MatchState) {
  const rows = battingRows(getBatTeam(s), s);
  const zero = { runs: 0, ballsFaced: 0, fours: 0, sixes: 0 };
  const batter = (d: MatchState["currentStriker"]) => (d ? { ...zero, ...rows.find((p) => p.playerId === d.playerId), playerId: d.playerId, name: d.name } : null);
  const b = s.currentBowler;
  const f = b && bowlingRows(getBowlTeam(s), s).find((p) => p.playerId === b.playerId);
  return {
    striker: batter(s.currentStriker),
    nonStriker: batter(s.currentNonStriker),
    bowler: b ? { playerId: b.playerId, name: b.name, balls: f ? ballsBowled(f) : 0, runs: f?.runsConceded ?? 0, wickets: f?.wicketsTaken ?? 0 } : null,
  };
}
export type Batter = NonNullable<ReturnType<typeof current>["striker"]>;
export type Bowler = NonNullable<ReturnType<typeof current>["bowler"]>;

export const strikeRate = (p: { runs: number; ballsFaced: number }) => (p.ballsFaced ? ((p.runs * 100) / p.ballsFaced).toFixed(2).replace(/\.?0+$/, "") : "0");
export const economy = (runs: number, balls: number) => (balls ? ((runs * 6) / balls).toFixed(2) : "0");
export const extrasOf = (t: TeamDetails) => (t.extras ? t.extras.wide + t.extras.noBall + t.extras.bye + t.extras.legBye + t.extras.penalty : 0);

/** The batter who got out last. */
export function lastOut(s: MatchState): { player: PlayerStats; fall?: { score: number; wickets: number } } | null {
  const team = getBatTeam(s);
  const out = battingRows(team, s).filter((p) => p.state === "out");
  const fall = fallOfWickets(inningsBalls(s, team) ?? []).at(-1);
  const player = out.find((p) => p.playerId === fall?.playerId);
  if (player) return { player, fall };
  const at = (p: PlayerStats) => (p.wicketDetails ? p.wicketDetails.overNumber * 100 + p.wicketDetails.ballNumber : 0);
  const latest = out.reduce<PlayerStats | null>((a, p) => (!a || at(p) >= at(a) ? p : a), null);
  return latest && { player: latest };
}

export const IPL3D_CSS = `
@keyframes ipl3dRay { from { opacity: 0; transform: scale(0.3); } }
@keyframes ipl3dFade { from { opacity: 0; } }
@keyframes ipl3dFadeOut { to { opacity: 0; } }
@keyframes ipl3dFromLeft { from { opacity: 0.25; transform: translateX(-660px); } }
@keyframes ipl3dToLeft { to { opacity: 0.25; transform: translateX(-660px); } }
@keyframes ipl3dFromRight { from { opacity: 0.25; transform: translateX(1290px); } }
@keyframes ipl3dToRight { to { opacity: 0.25; transform: translateX(1290px); } }
@keyframes ipl3dSlide { from { transform: translateX(460px); } }
@keyframes ipl3dFlip { from { transform: rotateX(-180deg); } }
@keyframes ipl3dFace { 0%, 50% { opacity: 1; } 51%, 100% { opacity: 0; } }
@keyframes ipl3dPop { from { transform: scale(1.18); filter: brightness(1.5); } }
@keyframes ipl3dName { from { opacity: 0; transform: translateX(-30px); } }
@keyframes ipl3dMarquee { from { transform: translateX(-50%); } to { transform: none; } }
@keyframes ipl3dGhost { from { transform: none; } to { transform: translateX(-50%); } }
@keyframes ipl3dSwing { from { opacity: 0.2; transform: rotateY(90deg); } }
@keyframes ipl3dSwingOut { to { opacity: 0.2; transform: rotateY(90deg); } }
@keyframes ipl3dRow { from { opacity: 0; transform: scale(0.35, 0.1); } 55% { opacity: 1; transform: scale(1, 0.18); } }
@keyframes ipl3dZoom { from { opacity: 0; transform: scale(0.08); } }
@keyframes ipl3dZoomOut { to { opacity: 0; transform: scale(0.08); } }
@keyframes ipl3dRise { from { opacity: 0; transform: translateY(150px) scale(0.35, 0.3); } 60% { opacity: 0.65; } }
@keyframes ipl3dDrop { to { opacity: 0; transform: translateY(150px) scale(0.35, 0.3); } }
@keyframes ipl3dPlateL { from { transform: translateX(-560px); opacity: 0; } }
@keyframes ipl3dPlateR { from { transform: translateX(560px); opacity: 0; } }
@keyframes ipl3dUnfold { from { opacity: 0; clip-path: inset(0 50% 0 50%); transform: translateY(90px); } to { clip-path: inset(0 0 0 0); } }
@keyframes ipl3dFold { to { opacity: 0; clip-path: inset(0 50% 0 50%); transform: translateY(90px); } }
@keyframes ipl3dHue { 0% { color: #FF5FA8; } 25% { color: #FFD23F; } 50% { color: #4FE3C1; } 75% { color: #5FB4FF; } 100% { color: #FF5FA8; } }
@keyframes ipl3dSheen { 0% { transform: translateX(-300px) skewX(-24deg); } 22%, 100% { transform: translateX(1300px) skewX(-24deg); } }
`;
