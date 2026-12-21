"use client";

/**
 * IPL 3D score bar: flat strip over the full width, 120 px high, flush with the bottom of the 1920×1080 canvas.
 * The orange box flips from one fact to the next; in a chase the bowler makes way for "to win / runs / balls".
 * A four, six or wicket runs across everything between the score and the bowling team.
 */
import { useEffect, useState } from "react";
import { MatchInfo, MatchState, lastOverBalls } from "../types";
import { ballsLeft, getBatTeam, getBowlTeam, oversText, runRate, teamBalls, teamCodes } from "../helpers";
import { isChase } from "../TargetTab";
import { Burst, ballKind, useBallBurst } from "../aero/AeroProScoreBar";
import { BatIcon, matchLine } from "../world/shared";
import { Batter, GREY, LEFT_RAYS, RIGHT_RAYS, Rays, TeamName, Tone, centre, current, cut, fit, toneOf, useMotion } from "./shared";

const H = 120;
const END = 192; // team panel at each end
const BAT_X = 648;
const BOX_X = 1090;
const BOWL_X = 1278;
const END_X = 1920 - END;
const BOWL_W = END_X - BOWL_X;

const at = (left: number, top: number, width: number, height: number): React.CSSProperties => ({ position: "absolute", left, top, width, height });

/** Light corner and thin top edge that every panel has. */
function Gloss() {
  return (
    <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0 }} aria-hidden>
      <polygon points="42,0 100,0 100,34 62,20" fill="#FFF" opacity="0.13" />
      <polygon points="74,0 100,0 100,62" fill="#FFF" opacity="0.08" />
      <rect width="100" height="1.6" fill="#FFF" opacity="0.35" />
    </svg>
  );
}

function BatterRow({ p, striker, tone }: { p: Batter | null; striker: boolean; tone: Tone }) {
  if (!p) return <div style={{ flex: 1 }} />;
  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 6, color: tone.fg, minWidth: 0 }}>
      <span style={{ width: 26, flexShrink: 0 }}>{striker && <BatIcon size={24} color={tone.fg} />}</span>
      <span key={p.playerId} style={{ ...cut, flex: 1, fontSize: fit(p.name, 31, 16, 0.7), fontWeight: 600, textTransform: "uppercase", animation: "ipl3dName 0.45s ease-out both" }}>
        {p.name}
      </span>
      <span key={p.runs} style={{ fontSize: 35, fontWeight: 800, animation: "ipl3dPop 0.4s ease-out both" }}>
        {p.runs}
      </span>
      <span style={{ fontSize: 22, fontWeight: 600, minWidth: 30, paddingTop: 7 }}>{p.ballsFaced}</span>
    </div>
  );
}

/** The over as squares, boundaries in the colour of the batting team and pale ones for the balls to come. */
function OverSquares({ balls, hit }: { balls: string[]; hit: Tone }) {
  const shown = balls.slice(-10);
  const d = shown.length > 8 ? 36 : 42;
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {shown.map((b, i) => {
        const kind = ballKind(b);
        const bg = kind === "wicket" ? "#E32A1B" : kind === "four" || kind === "six" ? hit.bg : "#FFFFFF";
        const fg = kind === "wicket" ? "#FFF" : bg === hit.bg ? hit.fg : "#16130A";
        return (
          <span
            key={`${balls.length - shown.length + i}-${b}`}
            style={{ ...centre, width: d, height: d, flexShrink: 0, background: bg, color: fg, fontWeight: 800, fontSize: d * (b.length > 3 ? 0.32 : b.length > 1 ? 0.42 : 0.68), animation: i === shown.length - 1 ? "ipl3dPop 0.4s ease-out both" : undefined }}
          >
            {kind === "dot" ? <i style={{ width: d * 0.52, height: d * 0.52, borderRadius: "50%", background: "#0B0B0B" }} /> : b}
          </span>
        );
      })}
      {Array.from({ length: Math.max(0, 6 - shown.length) }, (_, i) => (
        <span key={`e${i}`} style={{ width: d, height: d, background: "#FBF3C4" }} />
      ))}
    </div>
  );
}

/** What the orange box turns through, two short lines each. */
function facts(s: MatchState, info: MatchInfo): [string, string][] {
  const bat = getBatTeam(s);
  const left = ballsLeft(s.totalOvers, bat);
  const balls = teamBalls(bat);
  const need = Math.max(0, getBowlTeam(s).score + 1 - bat.score);
  const rate = runRate(bat);
  const list: [string, string][] = [];
  const live = !s.matchComplete && !s.superOverPending && !s.superOverActive;
  if (isChase(s)) {
    if (balls) list.push([`CRR: ${rate.toFixed(2)}`, `RRR: ${left ? ((need * 6) / left).toFixed(2) : "-"}`]);
  } else if (live && balls) {
    list.push([`CRR: ${rate.toFixed(2)}`, `PROJ: ${Math.round((rate * s.totalOvers) || 0)}`]);
  }
  if (balls) {
    const sum = (k: "fours" | "sixes") => bat.playingXI.reduce((n, p) => n + (p[k] || 0), 0);
    list.push([`FOURS: ${sum("fours")}`, `SIXES: ${sum("sixes")}`]);
  }
  if (isChase(s)) list.push([`NEED ${need} RUN${need === 1 ? "" : "S"}`, `FROM ${left} BALL${left === 1 ? "" : "S"}`]);
  if (live && s.firstInnings && s.tossWinner) {
    const [a, b] = teamCodes(s.team1.name, s.team2.name);
    list.push([`TOSS: ${s.tossWinner === s.team1.name ? a : b}`, `CHOSE TO ${/bowl|field/i.test(s.choice || "") ? "BOWL" : "BAT"}`]);
  }
  if (info.stage) list.push(["STAGE", info.stage.replace(/_/g, " ").toUpperCase()]);
  return list.length ? list : [[`${s.totalOvers}`, "OVERS MATCH"]];
}

/** The word running from left to right over giant pale letters going the other way. */
function Takeover({ b, tone }: { b: Burst; tone: Tone }) {
  const word = b.kind.toUpperCase();
  const n = word.length > 4 ? 4 : 7;
  const row = (count: number) => Array.from({ length: count * 2 }, (_, i) => <span key={i}>{word}</span>);
  return (
    <div style={{ ...at(BAT_X, 0, END_X - BAT_X, H), overflow: "hidden", background: `linear-gradient(180deg, ${tone.light} 0%, ${tone.bg} 55%, ${tone.light} 100%)`, animation: "ipl3dFade 0.18s ease-out both", fontWeight: 800, whiteSpace: "nowrap" }}>
      <div style={{ position: "absolute", left: 0, top: -92, display: "flex", gap: 40, fontSize: 250, lineHeight: 1.1, color: "#FFF", opacity: 0.42, width: "max-content", animation: "ipl3dGhost 9s linear infinite" }}>{row(6)}</div>
      <div style={{ position: "absolute", left: 0, top: 4, width: "max-content", display: "flex", animation: `ipl3dMarquee ${word.length > 4 ? 6 : 7}s linear infinite` }}>
        {Array.from({ length: n * 2 }, (_, i) => (
          <span key={i} style={{ paddingRight: 34, fontSize: 82, lineHeight: `${H - 8}px`, color: tone.fg, transform: "skewX(-12deg)", textShadow: tone.fg === "#FFFFFF" ? "3px 4px 0 #3D5F74, 5px 7px 0 rgba(20,45,65,0.55)" : "3px 4px 0 #8C8246, 5px 7px 0 rgba(120,110,50,0.5)" }}>
            {word}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Counts up every `ms`, to take turns between panels. */
function useTurn(ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((v) => v + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
  return n;
}

export function Ipl3dBar({ state, info }: { state: MatchState; info: MatchInfo }) {
  const burst = useBallBurst(state);
  const turn = useTurn(5000);
  const bat = getBatTeam(state);
  const bowl = getBowlTeam(state);
  const tBat = toneOf(state, bat);
  const tBowl = toneOf(state, bowl);
  const [codeBowl, codeBat] = teamCodes(bowl.name, bat.name);
  const { striker, nonStriker, bowler } = current(state);
  const chase = isChase(state);
  const over = state.matchComplete || !!state.superOverPending;
  const items = facts(state, info);
  // In a chase the equation gets the last two turns of every round.
  const step = turn % (items.length + (chase ? 2 : 0));
  const equation = chase && step >= items.length;
  const box = equation ? (["TO WIN", ""] as const) : items[step % items.length];
  const score = `${bat.score}-${bat.wickets}`;
  const under = state.matchComplete ? "RESULT" : state.superOverPending ? "MATCH TIED" : state.superOverActive ? "SUPER OVER" : chase ? `TARGET - ${bowl.score + 1}` : "1ST INNINGS";
  const need = Math.max(0, bowl.score + 1 - bat.score);

  const left = useMotion("ipl3dFromLeft 0.75s cubic-bezier(0.15,0.8,0.3,1)", "ipl3dToLeft 0.45s ease-in");
  const right = useMotion("ipl3dFromRight 0.8s cubic-bezier(0.15,0.8,0.3,1)", "ipl3dToRight 0.45s ease-in");

  return (
    <div style={{ position: "absolute", left: 0, bottom: 0, width: 1920, height: H, overflow: "hidden", zIndex: 101 }}>
      {/* Batting side and score */}
      <div style={{ ...at(0, 0, BAT_X, H), ...left, background: GREY }}>
        <Gloss />
        <div style={{ ...at(0, 0, END, H), background: "#0B0B0C", overflow: "hidden" }}>
          <Rays w={END} h={H} cx={END * 0.62} cy={H / 2} rx={END * 0.62} ry={H * 0.75} angles={LEFT_RAYS} color={tBat.ray} />
          <TeamName name={bat.name} size={24} style={at(46, 0, END - 52, H)} />
        </div>
        <div style={{ ...centre, ...at(END, 12, 100, 60), color: "#FFF", fontSize: 32, fontWeight: 800 }}>{codeBat}</div>
        <div style={{ ...centre, ...at(END, 72, 100, 36), color: "#FFF", fontSize: 24, fontWeight: 700 }}>
          <i style={{ fontWeight: 600, marginRight: 6 }}>v</i>
          {codeBowl}
        </div>
        <div style={{ ...centre, ...at(296, 12, 210, 62), background: tBat.bg, boxShadow: "0 2px 6px rgba(0,0,0,0.5)", color: tBat.fg, fontWeight: 800, fontSize: fit(score, 56, 5) }}>
          <span key={score} style={{ animation: "ipl3dPop 0.45s ease-out both" }}>
            {score}
          </span>
        </div>
        <div style={{ ...centre, ...at(508, 12, 138, 62), color: "#FFF", fontSize: 29, fontWeight: 600 }}>{oversText(teamBalls(bat), 0)}/{state.totalOvers}</div>
        <div style={{ ...centre, ...at(296, 80, 340, 34), color: "#FFF", fontSize: 25, fontWeight: 700, whiteSpace: "nowrap" }}>{under}</div>
      </div>

      {/* Batters, orange box, bowler, bowling side */}
      <div style={{ ...at(BAT_X, 0, 1920 - BAT_X, H), ...right }}>
        <div style={{ position: "absolute", left: -BAT_X, top: 0, width: 1920, height: H }}>
          <div style={{ ...at(BAT_X, 0, END_X - BAT_X, H), background: GREY }}>
            <Gloss />
          </div>
          {over ? (
            <div style={{ ...centre, ...at(BAT_X, 0, END_X - BAT_X, H), padding: "0 30px", background: tBat.bg, color: tBat.fg, fontWeight: 800, textAlign: "center", textTransform: "uppercase", lineHeight: 1.1, fontSize: fit(matchLine(state), 50, 32, 0.6), animation: "ipl3dFade 0.6s both" }}>
              <Gloss />
              {matchLine(state)}
            </div>
          ) : (
            <>
              <div style={{ ...at(BAT_X, 0, BOX_X - BAT_X, H), background: tBat.bg, padding: "2px 10px 4px 8px", display: "flex", flexDirection: "column", boxSizing: "border-box" }}>
                <Gloss />
                <BatterRow p={striker} striker tone={tBat} />
                <div style={{ height: 2, flexShrink: 0, background: `linear-gradient(90deg, transparent, ${tBat.fg === "#FFFFFF" ? "#BFF0FF" : "#FFF6BF"} 30%, transparent)` }} />
                <BatterRow p={nonStriker} striker={false} tone={tBat} />
              </div>

              <div style={{ ...at(BOX_X, 0, BOWL_X - BOX_X, H), perspective: 700, background: "linear-gradient(180deg,#3B4696,#0A126A)" }}>
                <div key={equation ? "eq" : step} style={{ ...centre, position: "absolute", inset: 0, flexDirection: "column", background: equation ? "#0B0B0C" : "linear-gradient(180deg,#FFB13A,#FF9A0C)", color: equation ? "#FFF" : "#231400", fontWeight: 800, fontSize: equation ? 32 : 24, lineHeight: 1.45, textAlign: "center", animation: "ipl3dFlip 0.6s ease-in-out backwards" }}>
                  {box.filter(Boolean).map((t) => (
                    <span key={t} style={{ ...cut, maxWidth: "96%", fontSize: equation ? undefined : fit(t, 24, 11, 0.6) }}>
                      {t}
                    </span>
                  ))}
                  <i style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,#3B4696,#0A126A)", opacity: 0, animation: "ipl3dFace 0.6s linear" }} />
                </div>
              </div>

              <div style={{ ...at(BOWL_X, 0, BOWL_W, H), overflow: "hidden" }}>
                {equation ? (
                  <div key="eq" style={{ position: "absolute", inset: 0, display: "flex", animation: "ipl3dSlide 0.45s ease-out 0.3s backwards" }}>
                    {(
                      [
                        [need === 1 ? "RUN" : "RUNS", need, tBat],
                        ["BALLS", ballsLeft(state.totalOvers, bat), tBowl],
                      ] as const
                    ).map(([label, n, t]) => (
                      <div key={label} style={{ position: "relative", flex: 1, background: t.bg, color: t.fg, textAlign: "center" }}>
                        <Gloss />
                        <div style={{ paddingTop: 8, fontSize: 30, lineHeight: "38px", fontWeight: 600 }}>{label}</div>
                        <div key={n} style={{ fontSize: 56, lineHeight: "62px", fontWeight: 800, animation: "ipl3dPop 0.45s ease-out both" }}>
                          {n}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div key="bowler" style={{ position: "absolute", inset: 0, background: tBowl.bg, color: tBowl.fg, padding: "4px 12px 0", boxSizing: "border-box", animation: "ipl3dSlide 0.45s ease-out backwards" }}>
                    <Gloss />
                    {bowler && (
                      <div style={{ height: 58, display: "flex", alignItems: "center", justifyContent: "center", gap: 18 }}>
                        <span key={bowler.playerId} style={{ ...cut, fontSize: fit(bowler.name, 31, 15, 0.7), fontWeight: 600, textTransform: "uppercase", animation: "ipl3dName 0.45s ease-out both" }}>
                          {bowler.name}
                        </span>
                        <span style={{ flexShrink: 0, fontSize: 32, fontWeight: 800, whiteSpace: "nowrap" }}>
                          {bowler.wickets} - {bowler.runs}
                          <span style={{ fontSize: 21, fontWeight: 600, marginLeft: 5 }}>{oversText(bowler.balls, 0)}</span>
                        </span>
                      </div>
                    )}
                    <div style={{ position: "absolute", left: 12, bottom: 10 }}>
                      <OverSquares balls={lastOverBalls(state)} hit={tBat} />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
          {burst && <Takeover key={burst.id} b={burst} tone={burst.kind === "wicket" ? tBowl : tBat} />}
          <div style={{ ...at(END_X, 0, END, H), background: "#0B0B0C", borderLeft: "2px solid #8E8E90", boxSizing: "border-box", overflow: "hidden" }}>
            <Rays w={END} h={H} cx={END * 0.38} cy={H / 2} rx={END * 0.62} ry={H * 0.75} angles={RIGHT_RAYS} color={tBowl.ray} />
            <TeamName name={bowl.name} size={24} style={at(6, 0, END - 52, H)} />
          </div>
        </div>
      </div>
    </div>
  );
}
