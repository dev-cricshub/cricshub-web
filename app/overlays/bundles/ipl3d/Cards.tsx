"use client";

/** IPL 3D glass cards: they swing in from the side like a door and their rows unfold one by one. */
import { useEffect, useState } from "react";
import { MatchInfo, MatchState, TeamDetails } from "../types";
import { dismissalText, getBatTeam, getBowlTeam, oversText, runRate, teamBalls } from "../helpers";
import { BallIcon, BatIcon, BatRow, ballsBowled, battingRows, bowlingRows, matchLine } from "../world/shared";
import { CREASE, RayHeader, Tone, centre, current, cut, dotsBowled, economy, eventLine, extrasOf, fallOfWickets, fit, inningsBalls, strikeRate, toneOf, useMotion } from "./shared";

export interface CardProps {
  state: MatchState;
  info: MatchInfo;
}

const upper: React.CSSProperties = { ...cut, textTransform: "uppercase" };
const unfold = (i: number, from = 0.45): React.CSSProperties => ({ animation: `ipl3dRow 0.42s ease-out ${from + i * 0.07}s backwards` });
const otherTeam = (s: MatchState, t: TeamDetails) => (t.name === s.team1.name ? s.team2 : s.team1);
const isIn = (p: BatRow) => p.state === "in" || p.state === "notout";

/** Glass pane in perspective. `tilt` > 0 puts the right side further away. */
function Pane({ x, y, w, h, tilt, children }: { x: number; y: number; w: number; h: number; tilt: number; children: React.ReactNode }) {
  const motion = useMotion("ipl3dSwing 0.75s cubic-bezier(0.2,0.75,0.3,1)", "ipl3dSwingOut 0.4s ease-in");
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, perspective: 2000, zIndex: 100 }}>
      <div style={{ ...motion, position: "absolute", inset: 0, transform: `rotateY(${tilt}deg)` }}>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(52,86,176,0.62), rgba(62,82,140,0.5) 55%, rgba(120,130,150,0.42))", border: "3px solid rgba(255,255,255,0.8)", boxShadow: "inset 0 0 60px rgba(255,255,255,0.12), 0 20px 60px rgba(0,0,0,0.35)" }} />
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          <i style={{ position: "absolute", top: 0, left: 0, width: 160, height: "100%", background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent)", animation: "ipl3dSheen 8s ease-in-out 1.4s infinite backwards" }} />
        </div>
        {children}
      </div>
    </div>
  );
}

const rowLine: React.CSSProperties = { borderTop: "1.5px solid rgba(255,255,255,0.45)", borderBottom: "1.5px solid rgba(0,0,0,0.45)", boxSizing: "border-box" };

// ── Full cards ──

const FW = 1180;
const FH = 990;
const IN = FW - 56; // width inside the glass

function FullFrame({ state, info, title, left, right, children }: CardProps & { title: React.ReactNode; left: Tone; right: Tone; children: React.ReactNode }) {
  const line = eventLine(state, info);
  return (
    <Pane x={(1920 - FW) / 2} y={45} w={FW} h={FH} tilt={9}>
      <RayHeader w={IN} h={118} left={left.ray} right={right.ray} style={{ position: "absolute", left: 28, top: 28 }}>
        {title}
      </RayHeader>
      <div style={{ ...upper, position: "absolute", left: 28, top: 150, width: IN, height: 44, lineHeight: "44px", textAlign: "center", color: "#FFF", fontWeight: 700, fontSize: fit(line, 26, 60, 0.7), borderBottom: "2px solid #35C3F2" }}>{line}</div>
      <div style={{ position: "absolute", left: 28, top: 204, width: IN }}>{children}</div>
    </Pane>
  );
}

const TeamTitle = ({ name }: { name: string }) => <span style={{ fontSize: fit(name, 42, 26, 0.65) }}>{name}</span>;

/** Run rate, extras, overs and the score of an innings. */
function Totals({ team, tone }: { team: TeamDetails; tone: Tone }) {
  const item = (label: string, v: React.ReactNode, i: number) => (
    <div key={label} style={{ ...centre, gap: 10, flex: 1, height: 54, background: "linear-gradient(180deg,#FFFFFF,#DADCE2)", color: "#111", fontSize: 24, fontWeight: 600, ...unfold(i, 1.1) }}>
      {label} <b style={{ fontSize: 35, fontWeight: 800 }}>{v}</b>
    </div>
  );
  return (
    <div style={{ position: "absolute", left: 0, top: 672, width: IN, height: 82, display: "flex", alignItems: "center", gap: 20 }}>
      {item("RUN-RATE", runRate(team).toFixed(2), 0)}
      {item("EXTRAS", extrasOf(team), 1)}
      {item("OVERS", oversText(teamBalls(team), 0), 2)}
      <div style={{ ...centre, width: 260, height: 82, background: tone.bg, color: tone.fg, border: "3px solid #FFF", boxSizing: "border-box", fontSize: 50, fontWeight: 800, ...unfold(3, 1.1) }}>
        {team.score} - {team.wickets}
      </div>
    </div>
  );
}

/** "c Rahul b Bumrah" as its two halves, so the bowlers line up. */
function howOut(p: BatRow): [string, string] {
  if (p.state === "waiting") return ["", ""];
  if (p.state !== "out") return ["NOT OUT", ""];
  const text = dismissalText(p) || "OUT";
  const cb = /^(c & b .*)$/.exec(text);
  if (cb) return ["", text];
  const m = /^(.*?)\s?\b(b .+)$/.exec(text);
  return m ? [m[1], m[2]] : [text, ""];
}

export function Ipl3dBattingCard({ team, state, info }: CardProps & { team: TeamDetails }) {
  const tone = toneOf(state, team);
  const rows = battingRows(team, state).filter((p) => p.state !== "waiting");
  const count = Math.max(11, rows.length);
  const h = 650 / count;
  return (
    <FullFrame state={state} info={info} title={<TeamTitle name={team.name} />} left={tone} right={tone}>
      {Array.from({ length: count }, (_, i) => {
        const p = rows[i];
        const on = !!p && isIn(p);
        const [how, by] = p ? howOut(p) : ["", ""];
        return (
          <div key={i} style={{ height: h, paddingBottom: 5, boxSizing: "border-box", ...unfold(i) }}>
            <div style={{ ...rowLine, height: "100%", display: "flex", alignItems: "center", padding: "0 22px", background: on ? CREASE : tone.bg, color: on ? "#FFF" : tone.fg, fontSize: 26, fontWeight: 600 }}>
              {p && (
                <>
                  <span style={{ ...upper, width: 380, fontWeight: 800, fontSize: fit(p.name, 28, 20, 0.75) }}>{p.name}</span>
                  <span style={{ ...cut, width: by ? 270 : 530, paddingRight: 10, boxSizing: "border-box" }}>{how}</span>
                  {by && <span style={{ ...cut, width: 260 }}>{by}</span>}
                  <span style={{ flex: 1, textAlign: "right", fontSize: 33, fontWeight: 800 }}>{p.runs}</span>
                  <span style={{ width: 74, textAlign: "right", fontSize: 23 }}>{p.ballsFaced}</span>
                </>
              )}
            </div>
          </div>
        );
      })}
      <Totals team={team} tone={tone} />
    </FullFrame>
  );
}

const FIGURES = ["DOT BALLS", "OVERS", "RUNS", "WICKETS", "ECONOMY"];

/** Bowlers in the order they came on when the history knows it, with their figures. */
function figures(team: TeamDetails, s: MatchState) {
  const balls = inningsBalls(s, otherTeam(s, team));
  const order = [...new Set((balls ?? []).map((b) => b.previousBowlerId))];
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : 99);
  const rows = bowlingRows(team, s).map((p) => {
    const n = ballsBowled(p);
    return { id: p.playerId, name: p.name, values: [balls ? dotsBowled(balls, p.playerId) : "-", oversText(n, 0), p.runsConceded, p.wicketsTaken, economy(p.runsConceded, n)] };
  });
  return { balls, rows: rows.sort((a, b) => rank(a.id) - rank(b.id)) };
}

export function Ipl3dBowlingCard({ team, state, info }: CardProps & { team: TeamDetails }) {
  const other = otherTeam(state, team);
  const tone = toneOf(state, team);
  const { rows, balls } = figures(team, state);
  const falls = fallOfWickets(balls ?? []);
  const cols = Math.max(10, falls.length);
  const h = Math.min(48, 432 / Math.max(1, rows.length));
  const cell: React.CSSProperties = { width: 158, flexShrink: 0, textAlign: "center" };
  return (
    <FullFrame state={state} info={info} title={<TeamTitle name={team.name} />} left={tone} right={tone}>
      <div style={{ display: "flex", height: 44, alignItems: "center", color: "#FFF", fontSize: 24, fontWeight: 700, animation: "ipl3dFade 0.5s ease-out 0.5s backwards" }}>
        <span style={{ flex: 1 }} />
        {FIGURES.map((f) => (
          <span key={f} style={cell}>
            {f}
          </span>
        ))}
      </div>
      {rows.map((p, i) => (
        <div key={p.id} style={{ height: h, paddingBottom: 4, boxSizing: "border-box", ...unfold(i) }}>
          <div style={{ ...rowLine, display: "flex", alignItems: "center", height: "100%", background: tone.bg, color: tone.fg, fontSize: 26, fontWeight: 600 }}>
            <span style={{ ...upper, flex: 1, paddingLeft: 20, fontWeight: 700, fontSize: fit(p.name, 26, 18, 0.75) }}>{p.name}</span>
            {p.values.map((v, c) => (
              <span key={c} style={cell}>
                {v}
              </span>
            ))}
          </div>
        </div>
      ))}
      {falls.length > 0 && (
        <div style={{ position: "absolute", left: 0, top: 502, width: IN, textAlign: "center", fontWeight: 800, ...unfold(0, 0.95) }}>
          <div style={{ height: 40, lineHeight: "40px", color: "#FFF", fontSize: 26 }}>FALL OF WICKETS</div>
          {(["#FF9A0C", "#0088C4"] as const).map((bg, r) => (
            <div key={bg} style={{ ...rowLine, display: "flex", height: 52, alignItems: "center", background: bg, color: r ? "#FFF" : "#231400", fontSize: 27 }}>
              <span style={{ width: 154, flexShrink: 0, fontSize: 24 }}>{r ? "SCORE" : "WICKET"}</span>
              {Array.from({ length: cols }, (_, i) => (
                <span key={i} style={{ flex: 1 }}>
                  {falls[i] ? (r ? falls[i].score : i + 1) : ""}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      <Totals team={other} tone={toneOf(state, other)} />
    </FullFrame>
  );
}

export function Ipl3dSummaryCard({ state, info }: CardProps) {
  const first = state.battingFirst?.name === state.team2.name ? state.team2 : state.team1;
  const second = otherTeam(state, first);
  const line = matchLine(state) || `${state.totalOvers} overs match`;
  const innings = (team: TeamDetails, k: number) => {
    const other = otherTeam(state, team);
    const tones = [toneOf(state, team), toneOf(state, other)];
    const best = battingRows(team, state)
      .filter((p) => p.state !== "waiting")
      .sort((a, b) => b.runs - a.runs || a.ballsFaced - b.ballsFaced);
    const bowlers = bowlingRows(other, state);
    const cell = (side: 0 | 1, i: number, children: React.ReactNode) => (
      <div key={side} style={{ ...rowLine, flex: 1, minWidth: 0, height: 57, display: "flex", alignItems: "center", padding: "0 16px", background: tones[side].bg, color: tones[side].fg, fontSize: 25, fontWeight: 700, ...unfold(i, 0.5 + k * 0.35) }}>
        {children}
      </div>
    );
    return (
      <div key={team.name} style={{ marginBottom: 14 }}>
        <div style={{ height: 66, background: "#000", color: "#FFF", display: "flex", alignItems: "center", gap: 14, padding: "0 20px", fontWeight: 800, ...unfold(0, 0.45 + k * 0.35) }}>
          <span style={{ ...upper, flex: 1, fontSize: fit(team.name, 34, 34, 0.7) }}>{team.name}</span>
          <span style={{ fontSize: 26, fontWeight: 600 }}>OVERS {oversText(teamBalls(team), 0)}</span>
          <span style={{ fontSize: 42 }}>
            {team.score} - {team.wickets}
          </span>
        </div>
        {[0, 1, 2, 3].map((i) => {
          const p = best[i];
          const b = bowlers[i];
          return (
            <div key={i} style={{ display: "flex", gap: 10, marginTop: 4 }}>
              {cell(
                0,
                i,
                p && (
                  <>
                    <span style={{ ...upper, flex: 1 }}>{p.name}</span>
                    <span style={{ fontSize: 30, fontWeight: 800 }}>
                      {p.runs}
                      {isIn(p) && "*"}
                    </span>
                    <span style={{ width: 58, textAlign: "right", fontSize: 21 }}>{p.ballsFaced}</span>
                  </>
                ),
              )}
              {cell(
                1,
                i,
                b && (
                  <>
                    <span style={{ ...upper, flex: 1 }}>{b.name}</span>
                    <span style={{ fontSize: 30, fontWeight: 800 }}>
                      {b.wicketsTaken} - {b.runsConceded}
                    </span>
                    <span style={{ width: 58, textAlign: "right", fontSize: 21 }}>{oversText(ballsBowled(b), 0)}</span>
                  </>
                ),
              )}
            </div>
          );
        })}
      </div>
    );
  };
  return (
    <FullFrame state={state} info={info} title={<span style={{ fontSize: 42, animation: "ipl3dHue 4s linear infinite" }}>MATCH SUMMARY</span>} left={toneOf(state, first)} right={toneOf(state, second)}>
      {innings(first, 0)}
      {innings(second, 1)}
      <div style={{ ...centre, position: "absolute", left: 0, top: 684, width: IN, height: 66, background: "linear-gradient(180deg,#FFFFFF,#DADCE2)", color: "#111", fontWeight: 800, textTransform: "uppercase", textAlign: "center", fontSize: fit(line, 31, 52, 0.6), ...unfold(0, 1.25) }}>{line}</div>
    </FullFrame>
  );
}

/** Both playing XIs side by side, with the captains and keepers marked. */
export function Ipl3dLineupsCard({ state, info }: CardProps) {
  const teams = [state.team1, state.team2];
  const count = Math.max(11, ...teams.map((t) => t.playingXI.length));
  const line = matchLine(state) || `${state.totalOvers} overs match`;
  return (
    <FullFrame state={state} info={info} title={<span style={{ fontSize: 42, animation: "ipl3dHue 4s linear infinite" }}>PLAYING XI</span>} left={toneOf(state, teams[0])} right={toneOf(state, teams[1])}>
      <div style={{ display: "flex", gap: 14 }}>
        {teams.map((t, side) => {
          const tone = toneOf(state, t);
          return (
            <div key={side} style={{ flex: 1, minWidth: 0 }}>
              <div style={{ ...centre, height: 62, padding: "0 16px", background: "#000", color: tone.text, fontWeight: 800, ...unfold(0, 0.4) }}>
                <span style={{ ...upper, fontSize: fit(t.name, 33, 22, 0.65) }}>{t.name}</span>
              </div>
              {Array.from({ length: count }, (_, i) => {
                const p = t.playingXI[i];
                const tags = p ? [t.captainId === p.playerId && "C", /^(wk|wicket)/i.test(p.role ?? "") && "WK"].filter(Boolean).join(" & ") : "";
                return (
                  <div key={i} style={{ height: 610 / count, paddingTop: 4, boxSizing: "border-box", ...unfold(i, 0.5 + side * 0.12) }}>
                    <div style={{ ...rowLine, height: "100%", display: "flex", alignItems: "center", gap: 14, padding: "0 20px", background: tone.bg, color: tone.fg, fontWeight: 700, fontSize: Math.min(28, 330 / count) }}>
                      {p && (
                        <>
                          <span style={{ ...upper, flex: 1 }}>{p.name}</span>
                          {tags && <span style={{ flexShrink: 0, fontWeight: 800 }}>({tags})</span>}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <div style={{ ...centre, position: "absolute", left: 0, top: 688, width: IN, height: 62, background: "linear-gradient(180deg,#FFFFFF,#DADCE2)", color: "#111", fontWeight: 800, textTransform: "uppercase", textAlign: "center", fontSize: fit(line, 31, 52, 0.6), ...unfold(0, 1.4) }}>{line}</div>
    </FullFrame>
  );
}

// ── Small cards that go with the score bar ──

const cardHead: React.CSSProperties = { position: "absolute", left: -6, top: -26 };

export function Ipl3dMiniBatting({ state }: { state: MatchState }) {
  const team = getBatTeam(state);
  const tone = toneOf(state, team);
  const rows = battingRows(team, state).filter((p) => p.state !== "waiting");
  const count = Math.max(8, rows.length);
  return (
    <Pane x={36} y={130} w={560} h={600} tilt={10}>
      <RayHeader w={572} h={118} left={tone.ray} right={tone.ray} style={cardHead}>
        <span style={{ fontSize: fit(team.name, 34, 15, 0.6) }}>{team.name}</span>
      </RayHeader>
      <div style={{ position: "absolute", left: 14, right: 14, top: 102 }}>
        {Array.from({ length: count }, (_, i) => {
          const p = rows[i];
          const on = !!p && isIn(p);
          return (
            <div key={i} style={{ ...rowLine, height: 482 / count, display: "flex", alignItems: "center", padding: "0 18px", background: on ? CREASE : tone.bg, color: on ? "#FFF" : tone.fg, fontWeight: 700, fontSize: count > 9 ? 23 : 26, ...unfold(i) }}>
              {p && (
                <>
                  <span style={{ ...upper, flex: 1 }}>{p.name}</span>
                  <span style={{ fontSize: count > 9 ? 27 : 32, fontWeight: 800 }}>{p.runs}</span>
                  <span style={{ width: 58, textAlign: "right", fontSize: 21 }}>{p.ballsFaced}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
    </Pane>
  );
}

export function Ipl3dMiniBowling({ state }: { state: MatchState }) {
  const team = getBowlTeam(state);
  const tone = toneOf(state, team);
  const { rows } = figures(team, state);
  const cell = (c: number): React.CSSProperties => ({ width: [112, 78, 72, 96, 104][c], flexShrink: 0, textAlign: "center" });
  const h = Math.min(56, 440 / Math.max(1, rows.length));
  return (
    <Pane x={1184} y={130} w={700} h={600} tilt={-10}>
      <RayHeader w={712} h={118} left={tone.ray} right={tone.ray} style={cardHead}>
        <span style={{ fontSize: fit(team.name, 36, 18, 0.6) }}>{team.name}</span>
      </RayHeader>
      <div style={{ position: "absolute", left: 14, right: 14, top: 98 }}>
        <div style={{ display: "flex", height: 38, alignItems: "center", color: "#FFF", fontSize: 17, fontWeight: 700, whiteSpace: "nowrap" }}>
          <span style={{ flex: 1 }} />
          {FIGURES.map((f, c) => (
            <span key={f} style={cell(c)}>
              {f}
            </span>
          ))}
        </div>
        {rows.map((p, i) => (
          <div key={p.id} style={{ ...rowLine, height: h, display: "flex", alignItems: "center", background: tone.bg, color: tone.fg, fontWeight: 700, fontSize: 24, ...unfold(i) }}>
            <span style={{ ...upper, flex: 1, paddingLeft: 14, fontSize: fit(p.name, 24, 13, 0.75) }}>{p.name}</span>
            {p.values.map((v, c) => (
              <span key={c} style={cell(c)}>
                {v}
              </span>
            ))}
          </div>
        ))}
      </div>
    </Pane>
  );
}

/** Striker, non-striker and bowler, one after the other, beside the score bar. */
export function Ipl3dPlayerCards({ state }: { state: MatchState }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTurn((v) => v + 1), 7000);
    return () => clearInterval(id);
  }, []);
  const { striker, nonStriker, bowler } = current(state);
  const cards: { id: string; name: string; bowls: boolean; stats: [string, React.ReactNode][] }[] = [];
  for (const p of [striker, nonStriker])
    if (p) cards.push({ id: p.playerId, name: p.name, bowls: false, stats: [["RUNS", p.runs], ["BALLS", p.ballsFaced], ["FOURS / SIXES", `${p.fours} / ${p.sixes}`], ["STRIKE RATE", strikeRate(p)]] });
  if (bowler) cards.push({ id: bowler.playerId, name: bowler.name, bowls: true, stats: [["OVERS", oversText(bowler.balls, 0)], ["RUNS", bowler.runs], ["WICKETS", bowler.wickets], ["ECONOMY", economy(bowler.runs, bowler.balls)]] });
  const motion = useMotion("ipl3dZoom 0.55s cubic-bezier(0.2,0.9,0.3,1.08)", "ipl3dZoomOut 0.35s ease-in");
  const card = cards[turn % Math.max(1, cards.length)];
  if (!card) return null;
  const tone = toneOf(state, card.bowls ? getBowlTeam(state) : getBatTeam(state));
  return (
    <div key={card.id} style={{ ...motion, position: "absolute", top: 236, ...(card.bowls ? { right: 70 } : { left: 70 }), width: 450, height: 640, zIndex: 100, background: "linear-gradient(180deg, rgba(120,140,205,0.6), rgba(90,105,150,0.5))", border: "2px solid rgba(255,255,255,0.55)", boxShadow: "0 18px 50px rgba(0,0,0,0.35)", boxSizing: "border-box" }}>
      <div style={{ ...centre, gap: 12, margin: "20px 10px 6px", height: 74, padding: "0 12px", background: "linear-gradient(90deg,#1B1B1D,#2C2C2F)", color: "#FFF", fontWeight: 800, textTransform: "uppercase" }}>
        {card.bowls ? <BallIcon size={34} color="#FFF" /> : <BatIcon size={36} color="#FFF" />}
        <span style={{ ...cut, fontSize: fit(card.name, 36, 14, 0.6) }}>{card.name}</span>
      </div>
      {card.stats.map(([label, v], i) => (
        <div key={label} style={{ position: "relative", height: 122, margin: "4px 24px 0", background: `linear-gradient(180deg, ${tone.bg}, ${tone.bg} 70%, ${tone.light} 160%)`, color: tone.fg, textAlign: "center", borderTop: "2px solid rgba(255,255,255,0.4)", boxSizing: "border-box", ...unfold(i, 0.35) }}>
          <div style={{ paddingTop: 8, fontSize: 26, lineHeight: "36px", fontWeight: 600 }}>{label}</div>
          <div style={{ fontSize: 50, lineHeight: "62px", fontWeight: 800 }}>{v}</div>
        </div>
      ))}
    </div>
  );
}
