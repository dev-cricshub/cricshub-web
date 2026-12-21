"use client";

/** IPL 3D lower thirds, the "need" panel and the partnership strip. */
import { MatchInfo, MatchState, TeamDetails } from "../types";
import { ballsLeft, dismissalText, fmt12, fmtDate, getBatTeam, getBowlTeam, oversText } from "../helpers";
import { isChase } from "../TargetTab";
import { BallIcon, BatIcon, matchLine } from "../world/shared";
import { LEFT_RAYS, RIGHT_RAYS, Rays, TeamBlock, Tone, centre, current, cut, dotsBowled, dotsFaced, economy, eventLine, fit, inningsBalls, lastOut, partnership, strikeRate, toneOf, useMotion } from "./shared";

const W = 1440;
const H = 186;
const TEAM_W = 380;

function Lower({ team, tone, children }: { team: TeamDetails; tone: Tone; children: React.ReactNode }) {
  const motion = useMotion("ipl3dRise 0.55s cubic-bezier(0.2,0.8,0.3,1)", "ipl3dDrop 0.35s ease-in");
  return (
    <div style={{ ...motion, position: "absolute", left: (1920 - W) / 2, bottom: 30, width: W, height: H, zIndex: 101, display: "flex", background: "linear-gradient(90deg,#050506 0%,#1C1C1E 45%,#2E2E31 100%)", boxShadow: "0 14px 34px rgba(0,0,0,0.45)", transformOrigin: "50% 100%" }}>
      <TeamBlock team={team} tone={tone} w={TEAM_W} h={H} />
      <div style={{ position: "relative", flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

function PlayerLower({ team, tone, icon, name, extra, tiles }: { team: TeamDetails; tone: Tone; icon: React.ReactNode; name: string; extra?: React.ReactNode; tiles: [string, React.ReactNode][] }) {
  return (
    <Lower team={team} tone={tone}>
      <div style={{ ...centre, height: 84, gap: 14, padding: "0 24px", color: "#FFF", fontWeight: 800, textTransform: "uppercase" }}>
        {icon}
        <span style={{ ...cut, fontSize: fit(name, 42, 26, 0.65) }}>{name}</span>
        {extra}
      </div>
      <div style={{ display: "flex", gap: 6, padding: "0 20px 0 14px" }}>
        {tiles.map(([label, v], i) => (
          <div key={label} style={{ flex: 1, height: 90, boxSizing: "border-box", background: tone.bg, border: "3px solid rgba(255,255,255,0.75)", color: tone.fg, textAlign: "center", animation: `ipl3dRow 0.4s ease-out ${0.3 + i * 0.06}s backwards` }}>
            <div style={{ paddingTop: 3, fontSize: 21, lineHeight: "30px", fontWeight: 600 }}>{label}</div>
            <div style={{ fontSize: 38, lineHeight: "44px", fontWeight: 800 }}>{v}</div>
          </div>
        ))}
      </div>
    </Lower>
  );
}

export function Ipl3dBatterLower({ state, end }: { state: MatchState; end: "striker" | "nonStriker" }) {
  const team = getBatTeam(state);
  const p = current(state)[end];
  if (!p) return null;
  const balls = inningsBalls(state, team);
  return (
    <PlayerLower
      key={p.playerId}
      team={team}
      tone={toneOf(state, team)}
      icon={<BatIcon size={42} color="#FFF" />}
      name={p.name}
      extra={
        <span style={{ fontSize: 40, whiteSpace: "nowrap" }}>
          {p.runs} <span style={{ fontSize: 25 }}>({p.ballsFaced})</span>
        </span>
      }
      tiles={[[balls ? "DOTS" : "BALLS", balls ? dotsFaced(balls, p.playerId) : p.ballsFaced], ["FOURS", p.fours], ["SIXES", p.sixes], ["STRIKE RATE", strikeRate(p)]]}
    />
  );
}

export function Ipl3dBowlerLower({ state }: { state: MatchState }) {
  const team = getBowlTeam(state);
  const p = current(state).bowler;
  if (!p) return null;
  const balls = inningsBalls(state, getBatTeam(state));
  return (
    <PlayerLower
      key={p.playerId}
      team={team}
      tone={toneOf(state, team)}
      icon={<BallIcon size={40} color="#FFF" />}
      name={p.name}
      tiles={[...(balls ? [["DOT BALLS", dotsBowled(balls, p.playerId)] as [string, number]] : []), ["OVERS", oversText(p.balls, 0)], ["RUNS", p.runs], ["WICKETS", p.wickets], ["ECONOMY", economy(p.runs, p.balls)]]}
    />
  );
}

/** The last batter to get out, how, and the score at that moment. */
export function Ipl3dWicketLower({ state }: { state: MatchState }) {
  const team = getBatTeam(state);
  const tone = toneOf(state, team);
  const last = lastOut(state);
  const p = last?.player;
  const name = p?.name ?? "No wicket yet";
  return (
    <Lower key={p?.playerId ?? "none"} team={team} tone={tone}>
      <div style={{ ...cut, position: "absolute", left: 26, top: 22, width: 740, lineHeight: "60px", color: "#FFF", fontWeight: 800, textTransform: "uppercase", fontSize: fit(name, 46, 24, 0.65), animation: "ipl3dName 0.4s ease-out 0.35s backwards" }}>{name}</div>
      <div style={{ position: "absolute", left: 26, top: 112, width: 760, display: "flex", alignItems: "center", gap: 20, animation: "ipl3dName 0.4s ease-out 0.45s backwards" }}>
        <span style={{ ...cut, flex: 1, color: "#FFF", fontSize: 32, fontWeight: 600 }}>{p && (dismissalText(p) || "Out")}</span>
        {last?.fall && (
          <span style={{ flexShrink: 0, color: "#FF3B30", fontSize: 30, fontWeight: 800 }}>
            FOW {last.fall.score} - {last.fall.wickets}
          </span>
        )}
      </div>
      <div style={{ ...centre, position: "absolute", right: 14, top: 12, width: 216, height: H - 24, boxSizing: "border-box", flexDirection: "column", background: tone.bg, border: "3px solid rgba(255,255,255,0.8)", color: tone.fg, fontWeight: 800, animation: "ipl3dRow 0.4s ease-out 0.3s backwards" }}>
        <span style={{ fontSize: p ? 72 : 52, lineHeight: 1.1 }}>{p ? p.runs : `${team.score}-${team.wickets}`}</span>
        <span style={{ fontSize: 28 }}>{p ? `${p.ballsFaced} BALL${p.ballsFaced === 1 ? "" : "S"}` : "SCORE"}</span>
      </div>
    </Lower>
  );
}

/** Text drawn wide, as on the panel in the reference. */
const Wide = ({ k = 1.22, style, children }: { k?: number; style?: React.CSSProperties; children: React.ReactNode }) => <span style={{ display: "inline-block", fontWeight: 800, transform: `scaleX(${k})`, ...style }}>{children}</span>;

const PLATE_W = 716;
const PLATE_H = 128;

function Plate({ team, tone, right }: { team: TeamDetails; tone: Tone; right?: boolean }) {
  const shape = right ? `0,0 ${PLATE_W - 60},0 ${PLATE_W},${PLATE_H} 0,${PLATE_H}` : `60,0 ${PLATE_W},0 ${PLATE_W},${PLATE_H} 0,${PLATE_H}`;
  const css = shape.split(" ").map((p) => p.replace(/(\d+),(\d+)/, "$1px $2px")).join(", ");
  return (
    <div style={{ position: "absolute", top: 356, [right ? "right" : "left"]: -14, width: PLATE_W, height: PLATE_H, animation: `${right ? "ipl3dPlateR" : "ipl3dPlateL"} 0.5s ease-out 0.4s backwards` }}>
      <div style={{ position: "absolute", inset: 0, clipPath: `polygon(${css})`, background: "linear-gradient(180deg,#2A2A2D,#0A0A0B)" }}>
        <Rays w={PLATE_W} h={PLATE_H} cx={190} cy={PLATE_H / 2} rx={170} ry={PLATE_H * 0.6} angles={LEFT_RAYS} color={tone.ray} />
        <Rays w={PLATE_W} h={PLATE_H} cx={PLATE_W - 190} cy={PLATE_H / 2} rx={170} ry={PLATE_H * 0.6} angles={RIGHT_RAYS} color={tone.ray} />
        <div style={{ ...centre, position: "absolute", inset: "0 150px", color: "#FFF", textTransform: "uppercase", textAlign: "center", lineHeight: 1.1, fontSize: fit(team.name, 36, 14, 0.6) }}>
          <Wide k={1.1} style={{ transform: "scaleX(1.1) skewX(-10deg)" }}>
            {team.name}
          </Wide>
        </div>
      </div>
      <svg width={PLATE_W} height={PLATE_H} viewBox={`0 0 ${PLATE_W} ${PLATE_H}`} style={{ position: "absolute", inset: 0, overflow: "visible" }} aria-hidden>
        <polygon points={shape} fill="none" stroke="#FFF" strokeWidth="3" />
      </svg>
    </div>
  );
}

/** The chase in one line. Outside a chase it shows where the match stands, so it also opens the stream. */
export function Ipl3dNeedPanel({ state, info }: { state: MatchState; info: MatchInfo }) {
  const bat = getBatTeam(state);
  const bowl = getBowlTeam(state);
  const chase = isChase(state);
  const sides = chase ? [bat, bowl] : [state.team1, state.team2];
  const need = Math.max(0, bowl.score + 1 - bat.score);
  const left = ballsLeft(state.totalOvers, bat);
  const motion = useMotion("ipl3dZoom 0.5s cubic-bezier(0.2,0.8,0.3,1)", "ipl3dZoomOut 0.35s ease-in");
  const number = (label: string, n: number, color: string) => (
    <div style={{ width: 420, textAlign: "center" }}>
      <div style={{ fontSize: 44, lineHeight: "60px" }}>
        <Wide>{label}</Wide>
      </div>
      <div key={n} style={{ fontSize: 128, lineHeight: "140px", color, textShadow: "0 3px 10px rgba(0,0,0,0.35)", animation: "ipl3dPop 0.45s ease-out both" }}>
        <Wide>{n}</Wide>
      </div>
    </div>
  );
  const line = matchLine(state) || `${state.totalOvers} overs match`;
  const place = [info.venue, fmtDate(info.matchDate), fmt12(info.matchTime)].filter(Boolean).join("  |  ");
  return (
    <div style={{ ...motion, position: "absolute", left: 236, top: 200, width: 1448, height: 490, zIndex: 100, color: "#FFF" }}>
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(20,52,150,0.78), rgba(22,44,110,0.72) 60%, rgba(40,52,80,0.6))", border: "3px solid rgba(255,255,255,0.55)", boxShadow: "0 24px 60px rgba(0,0,0,0.35)" }} />
      {chase ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 66, padding: "0 90px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          {number("NEED", need, toneOf(state, bat).text)}
          <div style={{ textAlign: "center", fontSize: 44, lineHeight: "62px" }}>
            <Wide>MORE</Wide>
            <br />
            <Wide>FROM</Wide>
          </div>
          {number(left === 1 ? "BALL" : "BALLS", left, toneOf(state, bowl).text)}
        </div>
      ) : (
        <div style={{ position: "absolute", left: 60, right: 60, top: 34, height: 300, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 24, textAlign: "center", textTransform: "uppercase", fontWeight: 800 }}>
          <span style={{ ...cut, maxWidth: "100%", fontSize: 32, color: "#8FDDFF" }}>{eventLine(state, info)}</span>
          <span style={{ fontSize: fit(line, 58, 30, 0.6), lineHeight: 1.2 }}>{line}</span>
          {place && <span style={{ ...cut, maxWidth: "100%", fontSize: fit(place, 30, 66, 0.7), fontWeight: 600 }}>{place}</span>}
        </div>
      )}
      <Plate team={sides[0]} tone={toneOf(state, sides[0])} />
      <Plate team={sides[1]} tone={toneOf(state, sides[1])} right />
      <div style={{ ...centre, position: "absolute", left: 1448 / 2 - 46, top: 356 + PLATE_H / 2 - 46, width: 92, height: 92, boxSizing: "border-box", borderRadius: "50%", background: "#0B0B0C", border: "7px solid #FFF", boxShadow: "0 0 0 3px #1A1A1C", fontSize: 36, animation: "ipl3dZoom 0.4s ease-out 0.7s backwards" }}>
        <Wide k={1.1}>Vs</Wide>
      </div>
    </div>
  );
}

export function Ipl3dPartnership({ state }: { state: MatchState }) {
  const motion = useMotion("ipl3dUnfold 0.6s cubic-bezier(0.2,0.8,0.3,1)", "ipl3dFold 0.35s ease-in");
  const { striker, nonStriker } = current(state);
  const balls = inningsBalls(state, getBatTeam(state));
  const p = balls && partnership(balls);
  const side = (b: typeof striker, right?: boolean) => (
    <div style={{ width: 640, minWidth: 0, textAlign: "center", color: "#FFF", animation: `${right ? "ipl3dPlateR" : "ipl3dPlateL"} 0.5s ease-out 0.25s backwards` }}>
      <span style={{ ...cut, display: "block", fontWeight: 800, textTransform: "uppercase", fontSize: fit(b?.name ?? "", 46, 22, 0.65) }}>{b?.name}</span>
    </div>
  );
  return (
    <div style={{ ...motion, position: "absolute", left: 76, bottom: 48, width: 1768, height: 150, zIndex: 101, background: "linear-gradient(180deg,#2B2B2D,#131314)", boxShadow: "0 14px 34px rgba(0,0,0,0.45)", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 30px", boxSizing: "border-box" }}>
      <svg width="1768" height="150" viewBox="0 0 1768 150" style={{ position: "absolute", left: 0, top: 0 }} aria-hidden>
        <path d="M0 0H1768V58Q500 62 0 8Z" fill="#6B6B6E" opacity="0.75" />
      </svg>
      {side(striker)}
      <div style={{ position: "relative", textAlign: "center", color: "#FFF", fontWeight: 800, whiteSpace: "nowrap" }}>
        <div style={{ fontSize: 28, lineHeight: "40px" }}>PARTNERSHIP</div>
        <div key={p?.runs} style={{ fontSize: 56, lineHeight: "68px", animation: "ipl3dPop 0.45s ease-out both" }}>
          {p ? `${p.runs} (${p.balls})` : "-"}
        </div>
      </div>
      {side(nonStriker, true)}
    </div>
  );
}
