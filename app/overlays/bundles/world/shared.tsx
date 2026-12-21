"use client";

import { useEffect, useState } from "react";
import { Archivo, Roboto_Condensed, Tinos } from "next/font/google";
import { MatchState, PlayerStats, TeamDetails } from "../types";
import { ballsLeft, getBatTeam, getBowlTeam, initials } from "../helpers";

export const cond = Roboto_Condensed({ subsets: ["latin"], style: ["normal", "italic"], display: "block" });
export const wide = Archivo({ subsets: ["latin"], display: "block" });
export const serif = Tinos({ subsets: ["latin"], weight: ["400", "700"], display: "block" });

export const K = {
  navy: "#00135C",
  navyDeep: "#020B3F",
  blue: "#0B47A8",
  edge: "#2F7DF0",
  gold: "#E6B422",
  yellow: "#FFE234",
  cyan: "#12C8F0",
  tab: "#0597D0",
  pink: "#F6058B",
  pinkHot: "#FF1FA8",
  magenta: "#B5179E",
  ink: "#1B0B45",
  white: "#FFFFFF",
};

type Pt = [number, number];

/** A sloped edge with a lightning-style step in the middle, from (top, 0) to (bottom, h). */
export function boltEdge(top: number, bottom: number, h: number, step = 9): Pt[] {
  const mid = (top + bottom) / 2;
  const d = bottom >= top ? step : -step;
  return [
    [top, 0],
    [mid + d, h * 0.56],
    [mid - d, h * 0.5],
    [bottom, h],
  ];
}
const pts = (p: Pt[]) => p.map(([x, y]) => `${x},${y}`).join(" ");
export const shift = (p: Pt[], dx: number): Pt[] => p.map(([x, y]) => [x + dx, y]);
/** The area between two edges. */
export const between = (a: Pt[], b: Pt[]) => pts([...a, ...[...b].reverse()]);
/** The strip between an edge and the same edge moved sideways. */
export const strip = (p: Pt[], dx: number) => between(p, shift(p, dx));

export function Logo({ team, size }: { team: TeamDetails; size: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = team.logoUrl && team.logoUrl !== "default" && failed !== team.logoUrl ? team.logoUrl : null;
  return (
    <span
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        borderRadius: url ? 6 : "50%",
        background: url ? "transparent" : K.navy,
        color: K.white,
        fontSize: size * 0.36,
        fontWeight: 700,
      }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" onError={() => setFailed(url)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      ) : (
        initials(team.name)
      )}
    </span>
  );
}

export function BatIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ display: "block" }}>
      <g transform="rotate(45 12 12)" fill={color}>
        <rect x="10.8" y="-2.5" width="2.4" height="9.5" rx="1.2" />
        <path d="M9 8q0-1.5 1.5-1.5h3q1.5 0 1.5 1.5v15.5q0 2-2 2h-2q-2 0-2-2z" />
      </g>
    </svg>
  );
}

export function BallIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} aria-hidden style={{ display: "block" }}>
      <circle cx="12" cy="12" r="10" strokeWidth="2" />
      <path d="M5.2 17 17 5.2M7 18.8 18.8 7" strokeWidth="1.6" strokeDasharray="2.4 1.6" />
    </svg>
  );
}

/** Rows of a card come in one after the other. */
export const rowIn = (i: number): React.CSSProperties => ({ animation: `worldName 0.4s ease-out ${0.25 + i * 0.05}s backwards` });

/** One line on where the match stands: the result, a tie, the chase, or the toss. */
export function matchLine(s: MatchState, withTeam = true): string {
  if (s.matchComplete) {
    if (s.winner) return `${s.winner} won${s.winBy ? ` by ${s.winBy.replace(/^(won\s+)?by\s+/i, "")}` : ""}`;
    return "Match over";
  }
  if (s.superOverPending) return "Match tied · super over next";
  if (s.superOverActive) return "Super over";
  if (!s.firstInnings) {
    const bat = getBatTeam(s);
    const left = ballsLeft(s.totalOvers, bat);
    const need = Math.max(0, getBowlTeam(s).score + 1 - bat.score);
    return `${withTeam ? `${bat.name} need` : "Need"} ${need} run${need === 1 ? "" : "s"} from ${left} ball${left === 1 ? "" : "s"}`;
  }
  if (s.tossWinner) return `${s.tossWinner} won the toss and opted to ${/bowl|field/i.test(s.choice || "") ? "bowl" : "bat"}`;
  return "";
}

/** The live feed names the batting orders by innings under team keys; the preview uses the innings keys. */
type Orders = MatchState & { team1BattingOrder?: PlayerStats[]; team2BattingOrder?: PlayerStats[] };

const batLists = (s: Orders) => [s.team1BattingOrder, s.team2BattingOrder, s.innings1BattingOrder, s.innings2BattingOrder];
const bowlLists = (s: MatchState) => [s.team1BowlingOrder, s.team2BowlingOrder];

/** A player is repeated across the XI and the innings lists: take the copy that is furthest on. */
function newest(team: TeamDetails, id: string, lists: (PlayerStats[] | undefined)[], progress: (p: PlayerStats) => number) {
  let best: PlayerStats | undefined;
  for (const list of [team.playingXI, ...lists])
    for (const p of list ?? []) if (p.playerId === id && (!best || progress(p) >= progress(best))) best = p;
  return best;
}

export type BatRow = PlayerStats & { state: "in" | "out" | "notout" | "waiting" };

/** Batters in the order they came in, then the rest of the XI. */
export function battingRows(team: TeamDetails, s: MatchState): BatRow[] {
  const xi = team.playingXI.map((p) => p.playerId);
  const progress = (p: PlayerStats) => p.ballsFaced * 1000 + p.runs + (p.wicketDetails ? 0.5 : 0);
  const batting = !s.matchComplete && getBatTeam(s).name === team.name;
  const order = batLists(s).flatMap((l) => l ?? []).map((p) => p.playerId).filter((id) => xi.includes(id));
  const rows = [...new Set([...order, ...xi])].map((id): BatRow => {
    const p = newest(team, id, batLists(s), progress)!;
    const crease = batting && (id === s.currentStriker?.playerId || id === s.currentNonStriker?.playerId);
    if (crease) return { ...p, state: "in" };
    if (p.wicketDetails) return { ...p, state: "out" };
    return { ...p, state: p.ballsFaced > 0 || p.runs > 0 ? "notout" : "waiting" };
  });
  return [...rows.filter((r) => r.state !== "waiting"), ...rows.filter((r) => r.state === "waiting")];
}

export const ballsBowled = (p: PlayerStats) => p.ballsBowled || Math.floor(p.overs || 0) * 6 + Math.round(((p.overs || 0) % 1) * 10);

/** Everyone who has bowled, best figures first. */
export function bowlingRows(team: TeamDetails, s: MatchState): PlayerStats[] {
  return team.playingXI
    .map((p) => newest(team, p.playerId, bowlLists(s), ballsBowled)!)
    .filter((p) => ballsBowled(p) > 0)
    .sort((a, b) => b.wicketsTaken - a.wicketsTaken || a.runsConceded / ballsBowled(a) - b.runsConceded / ballsBowled(b));
}

/** The two batters and the bowler, with zeroes for anyone the lists do not have yet. */
export function onField(s: MatchState) {
  const rows = battingRows(getBatTeam(s), s);
  const batter = (d: MatchState["currentStriker"]) => d && { name: d.name, runs: 0, ballsFaced: 0, ...rows.find((p) => p.playerId === d.playerId) };
  const b = s.currentBowler;
  const found = b && newest(getBowlTeam(s), b.playerId, bowlLists(s), ballsBowled);
  return {
    striker: batter(s.currentStriker),
    nonStriker: batter(s.currentNonStriker),
    bowler: b && { name: b.name, wickets: found?.wicketsTaken ?? 0, runs: found?.runsConceded ?? 0, balls: found ? ballsBowled(found) : 0 },
  };
}

/** True and false in turn while `on`: lets one panel show two things. */
export function useAlternate(on: boolean, ms: number) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setTick((v) => v + 1), ms);
    return () => clearInterval(id);
  }, [on, ms]);
  return on && tick % 2 === 0;
}

/** One line of text; scrolls sideways when it is too long for its box. */
export function Ticker({ text, max, style }: { text: string; max: number; style?: React.CSSProperties }) {
  const long = text.length > max;
  return (
    <div style={{ overflow: "hidden", whiteSpace: "nowrap", display: "flex", justifyContent: long ? "flex-start" : "center", ...style }}>
      {long ? (
        <div style={{ display: "flex", flexShrink: 0, animation: `worldTicker ${Math.round(text.length / 5)}s linear infinite` }}>
          {[0, 1].map((i) => (
            <span key={i} aria-hidden={i === 1} style={{ paddingRight: 70 }}>
              {text}
            </span>
          ))}
        </div>
      ) : (
        <span>{text}</span>
      )}
    </div>
  );
}

export const WORLD_CSS = `
@keyframes worldTicker { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@keyframes worldFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes worldOpen { from { clip-path: inset(-60px 50% -30px 50%); } to { clip-path: inset(-60px -30px -30px -30px); } }
@keyframes worldTabUp { from { transform: translateY(54px); } to { transform: none; } }
@keyframes worldName { from { opacity: 0; transform: translateX(-26px); } to { opacity: 1; transform: none; } }
@keyframes worldRise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
@keyframes worldSheen { 0% { transform: translateX(-260px); } 16%, 100% { transform: translateX(660px); } }
@keyframes worldBolt { 0% { transform: translateY(-70px); } 9%, 100% { transform: translateY(130px); } }
@keyframes worldFromLeft { from { opacity: 0; transform: translateX(-260px); } to { opacity: 1; transform: none; } }
@keyframes worldFromRight { from { opacity: 0; transform: translateX(260px); } to { opacity: 1; transform: none; } }
@keyframes worldPop { 0% { transform: scale(1.12); filter: brightness(1.5); } 100% { transform: scale(1); filter: none; } }
@keyframes worldTakeover { 0%, 100% { opacity: 0; } 10%, 70% { opacity: 1; } }
@keyframes worldWord { 0%, 70% { transform: none; } 100% { transform: translateY(26px); } }
@keyframes worldShard { from { transform: translate(-40px, -8px); } to { transform: translate(60px, 14px); } }
@keyframes worldSpark { from { transform: translateX(90px); } to { transform: translateX(-190px); } }
@keyframes worldSweep { 0% { transform: translateX(-420px); } 60%, 100% { transform: translateX(2000px); } }
@keyframes worldGlint { 0% { transform: translateX(-500px); } 55%, 100% { transform: translateX(1950px); } }
`;
