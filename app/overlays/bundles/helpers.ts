// ═══════════════════════════════════════════════════════════
// SHARED HELPERS — pure computation utilities
// Bundle-agnostic: no colors, no React, no styles
// ═══════════════════════════════════════════════════════════

import { MatchState, TeamDetails, PlayerStats } from "./types";

export const initials = (n: string) =>
  n
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export function fmt12(t: string | number[]) {
  if (!t) return "";
  let h: number, m: string | number;
  if (Array.isArray(t)) {
    h = t[0];
    m = t[1] !== undefined ? String(t[1]).padStart(2, "0") : "00";
  } else {
    const p = String(t).split(":");
    h = parseInt(p[0]);
    m = p[1] || "00";
  }
  return `${h % 12 || 12}:${m} ${h >= 12 ? "PM" : "AM"}`;
}

export function fmtDate(d: string | number[]) {
  if (!d) return "";
  const o = Array.isArray(d) ? new Date(d[0], d[1] - 1, d[2]) : new Date(d);
  return o.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function getBatTeam(s: MatchState): TeamDetails {
  if (!s.battingFirst) return s.team1;
  return s.firstInnings
    ? s.battingFirst.name === s.team1.name
      ? s.team1
      : s.team2
    : s.battingFirst.name === s.team1.name
      ? s.team2
      : s.team1;
}

export function getBowlTeam(s: MatchState): TeamDetails {
  const bat = getBatTeam(s);
  return bat.name === s.team1.name ? s.team2 : s.team1;
}

export const fmtSR = (v: number) => (v > 0 ? v.toFixed(1) : "—");
export const fmtEcon = (v: number) => (v > 0 ? v.toFixed(2) : "—");
/** Overs arrive in scorecard notation (16.4 = 16 overs and 4 balls), never as a decimal: always count in balls. */
export function oversToBalls(overs: number): number {
  const whole = Math.floor(overs || 0);
  return whole * 6 + Math.round(((overs || 0) - whole) * 10);
}

export function teamBalls(t: { overs: number; ballsPlayed?: number }): number {
  return t.ballsPlayed && t.ballsPlayed > 0 ? t.ballsPlayed : oversToBalls(t.overs);
}

export function ballsLeft(totalOvers: number, t: { overs: number; ballsPlayed?: number }): number {
  return Math.max(0, (totalOvers || 0) * 6 - teamBalls(t));
}

/** Runs per over so far (0 before the first ball). */
export function runRate(t: { score: number; overs: number; ballsPlayed?: number }): number {
  const balls = teamBalls(t);
  return balls > 0 ? (t.score * 6) / balls : 0;
}

export const fmtOv = (v: number) => (v > 0 ? v.toFixed(1) : "0.0");

/** Scorecard notation for how a batter got out: "c Rahul b Bumrah", "st b Kuldeep", "run out (Mankad)", ... */
export function dismissalText(p: PlayerStats): string {
  const d = p.wicketDetails;
  if (!d?.dismissalType) return "";
  const bowler = d.bowlerId?.name ?? "";
  const b = bowler ? ` b ${bowler}` : "";
  const key = d.dismissalType.toLowerCase().replace(/[^a-z]/g, "");
  switch (key) {
    case "bowled":
      return `b ${bowler}`.trim();
    case "caught":
    case "catch":
    case "caughtandbowled":
      return d.catcherId?.playerId && d.catcherId.playerId === d.bowlerId?.playerId
        ? `c & b ${bowler}`.trim()
        : `c ${d.catcherId?.name ?? ""}${b}`.replace(/\s+/g, " ").trim();
    case "lbw":
      return `lbw${b}`;
    case "stump":
    case "stumped":
      return `st${b}`;
    case "hitwicket":
      return `hit wicket${b}`;
    case "runout":
      return d.runOutMakerId?.name ? `run out (${d.runOutMakerId.name})` : "run out";
    case "mankad":
      return bowler ? `run out (Mankad, ${bowler})` : "run out (Mankad)";
    case "retiredout":
      return "retired out";
    case "obstructingthefield":
    case "obstructing":
      return "obstructing the field";
    case "hittheballtwice":
      return "hit the ball twice";
    default:
      return d.dismissalType;
  }
}

export const ROLE_META: Record<string, { label: string; color: string; bg: string }> = {
  BAT:             { label: "Batsman",       color: "#60A5FA", bg: "rgba(96,165,250,0.12)" },
  BWL:             { label: "Bowler",        color: "#C084FC", bg: "rgba(192,132,252,0.12)" },
  AR:              { label: "All-rounder",   color: "#34D399", bg: "rgba(52,211,153,0.12)" },
  WK:              { label: "Wicket-keeper", color: "#FCD34D", bg: "rgba(252,211,77,0.12)"  },
  BATSMAN:         { label: "Batsman",       color: "#60A5FA", bg: "rgba(96,165,250,0.12)" },
  BOWLER:          { label: "Bowler",        color: "#C084FC", bg: "rgba(192,132,252,0.12)" },
  "ALL-ROUNDER":   { label: "All-rounder",   color: "#34D399", bg: "rgba(52,211,153,0.12)" },
  "WICKET-KEEPER": { label: "Wicket-keeper", color: "#FCD34D", bg: "rgba(252,211,77,0.12)"  },
};

/** "NASU XI" → "NAS", "OM SAI BABA" → "OM". */
function shortCode(name: string) {
  const first = (name || "").trim().split(/\s+/)[0] || "—";
  return first.slice(0, 3).toUpperCase();
}

/** Initials, for when both first words give the same code: "Test Titans" → "TT", "Test Strikers" → "TS". */
function codeInitials(name: string) {
  const words = (name || "").trim().split(/\s+/).filter(Boolean);
  return words.length > 1 ? words.map((w) => w[0]).join("").slice(0, 3).toUpperCase() : shortCode(name);
}

/** Codes for the two sides that never read "TES v TES". */
export function teamCodes(a: string, b: string): [string, string] {
  const ca = shortCode(a);
  const cb = shortCode(b);
  if (ca !== cb) return [ca, cb];
  const ia = codeInitials(a);
  const ib = codeInitials(b);
  return ia !== ib ? [ia, ib] : [(a || "").trim().slice(0, 3).toUpperCase(), (b || "").trim().slice(-3).toUpperCase()];
}

/** 48 balls of 15 → "8(15)", 51 → "8.3(15)". */
export function oversText(balls: number, total: number) {
  const o = Math.floor(balls / 6);
  const b = balls % 6;
  return `${b ? `${o}.${b}` : o}${total ? `(${total})` : ""}`;
}
