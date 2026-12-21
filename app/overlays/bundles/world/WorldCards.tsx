"use client";

/** World T20 full-screen cards: match banner, batting and bowling cards, match summary and both line-ups, over a pink and violet splash. */
import { MatchInfo, MatchState, TeamDetails } from "../types";
import { dismissalText, fmt12, fmtDate, oversText, teamBalls } from "../helpers";
import { BallIcon, BatIcon, K, Logo, WORLD_CSS, ballsBowled, battingRows, between, boltEdge, bowlingRows, matchLine, rowIn, serif, strip } from "./shared";

const W = 1240;
const cut: React.CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 };
const upper: React.CSSProperties = { ...cut, textTransform: "uppercase" };
const rule = "1.5px solid #E1E3EC";

type CardProps = { state: MatchState; info?: MatchInfo | null };

/** Angular shards behind the card. */
function Splash() {
  return (
    <svg width="1920" height="1080" viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }} aria-hidden>
      <g style={{ animation: "worldFromLeft 0.7s cubic-bezier(0.2,0.8,0.2,1) both" }}>
        <polygon points="250,130 720,130 470,560 640,560 300,1000 330,690 60,900" fill="#4327E0" opacity="0.9" />
        <polygon points="0,250 150,130 560,130 330,470 480,470 0,1010" fill="#E0118A" opacity="0.92" />
        <polygon points="0,1010 210,800 170,1010 90,1080 0,1080" fill="#4327E0" opacity="0.85" />
        <polygon points="430,1010 560,790 900,790 800,900 960,1010" fill="#E0118A" opacity="0.88" />
      </g>
      <g style={{ animation: "worldFromRight 0.7s cubic-bezier(0.2,0.8,0.2,1) both" }}>
        <polygon points="1290,330 1500,130 1920,130 1700,300 1920,300 1920,560 1580,560" fill="#4327E0" opacity="0.62" />
        <polygon points="1920,600 1740,790 1800,790 1560,1010 1640,850 1480,850 1650,600" fill="#4327E0" opacity="0.5" />
        <polygon points="1700,130 1920,130 1920,220" fill="#E0118A" opacity="0.7" />
      </g>
    </svg>
  );
}

const TROPHY_L = boltEdge(6, 14, 72, 5);
const TROPHY_R = boltEdge(90, 82, 72, 5);

/** `role` is what the left team is doing (its icon); `plain` leaves out the row with both teams. */
function Frame({ info, state, left, right, role, plain, children }: CardProps & { left: TeamDetails; right: TeamDetails; role?: "bat" | "ball"; plain?: boolean; children: React.ReactNode }) {
  const title = info?.tournamentName || "CricsHub Live";
  const sub = [info?.stage, info?.venue].filter(Boolean).join("  |  ") || (state.totalOvers ? `${state.totalOvers} overs match` : "");
  const edge = role ? K.edge : K.gold;
  const icon = (kind: "bat" | "ball", color: string) => (kind === "bat" ? <BatIcon size={36} color={color} /> : <BallIcon size={34} color={color} />);
  const team = (t: TeamDetails): React.CSSProperties => ({ ...upper, flex: 1, padding: "0 12px", textAlign: "center", fontSize: t.name.length > 24 ? 21 : 30, color: K.navy });
  return (
    <div className={serif.className} style={{ position: "absolute", inset: 0, zIndex: 101, fontWeight: 700, animation: "worldFade 0.4s ease-out both" }}>
      <style>{WORLD_CSS}</style>
      <Splash />
      <div style={{ position: "absolute", left: "50%", top: "50%", width: W, transform: "translate(-50%, -50%)" }}>
        <div style={{ ...upper, width: "fit-content", maxWidth: 900, minWidth: 390, margin: "0 auto", padding: "0 30px", textAlign: "center", borderRadius: "7px 7px 0 0", background: K.tab, color: K.white, fontSize: 25, lineHeight: "42px" }}>{title}</div>
        <div style={{ borderRadius: 9, overflow: "hidden", background: K.white, boxShadow: "0 24px 60px rgba(0,0,0,0.45)" }}>
          {!plain && (
          <div style={{ display: "flex", alignItems: "center", height: 72 }}>
            <span style={{ width: 56, paddingLeft: 20, flexShrink: 0 }}>{role && icon(role, K.edge)}</span>
            <span style={team(left)}>{left.name}</span>
            <Logo team={left} size={56} />
            <svg width="96" height="72" viewBox="0 0 96 72" style={{ margin: "0 12px", flexShrink: 0 }} aria-hidden>
              <polygon points={between(TROPHY_L, TROPHY_R)} fill={K.navy} />
              <polygon points={strip(TROPHY_L, -5)} fill={edge} />
              <polygon points={strip(TROPHY_R, 5)} fill={edge} />
              <path d="M36 17h24v11c0 9-5 14-9 15v6h7v6H38v-6h7v-6c-4-1-9-6-9-15z" fill={K.gold} />
              <path d="M36 21h-7c0 9 3 14 9 15M60 21h7c0 9-3 14-9 15" fill="none" stroke={K.gold} strokeWidth="2.5" />
            </svg>
            <Logo team={right} size={56} />
            <span style={team(right)}>{right.name}</span>
            <span style={{ width: 56, flexShrink: 0 }}>{role && icon(role === "bat" ? "ball" : "bat", K.gold)}</span>
          </div>
          )}
          <div style={{ ...upper, height: 34, lineHeight: "34px", padding: "0 20px", textAlign: "center", background: K.navy, color: K.white, fontSize: 18 }}>{sub}</div>
          {children}
        </div>
      </div>
    </div>
  );
}

function Footer({ text }: { text: string }) {
  return <div style={{ ...upper, height: 64, lineHeight: "64px", padding: "0 24px", textAlign: "center", background: K.navy, color: K.yellow, fontSize: text.length > 55 ? 25 : 33, fontWeight: 400 }}>{text}</div>;
}

const SCORE_EDGE = boltEdge(4, 14, 58, 5);

/** Extras, overs and score of an innings, along the bottom of its card. */
function Totals({ team }: { team: TeamDetails }) {
  const e = team.extras;
  const extras = e ? e.wide + e.noBall + e.bye + e.legBye + e.penalty : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", height: 58, background: K.navy, color: K.yellow, fontSize: 25, textTransform: "uppercase" }}>
      <span style={{ width: 400, paddingLeft: 24 }}>Extras {extras}</span>
      <span style={{ flex: 1, textAlign: "center", paddingRight: 90 }}>Overs {oversText(teamBalls(team), 0)}</span>
      <span style={{ position: "relative", width: 270, lineHeight: "58px", textAlign: "center", color: K.white, fontSize: 34 }}>
        <svg width="270" height="58" viewBox="0 0 270 58" style={{ position: "absolute", inset: 0 }} aria-hidden>
          <polygon points={between(SCORE_EDGE, [[270, 0], [270, 58]])} fill={K.pink} />
        </svg>
        <span style={{ position: "relative" }}>
          {team.score} - {team.wickets}
        </span>
      </span>
    </div>
  );
}

export function WorldBattingCard({ team, state, info }: CardProps & { team: TeamDetails }) {
  const other = team.name === state.team1.name ? state.team2 : state.team1;
  return (
    <Frame info={info} state={state} left={team} right={other} role="bat">
      {battingRows(team, state)
        .slice(0, 11)
        .map((p, i) => {
          const on = p.state === "in";
          const came = p.state !== "waiting";
          return (
            <div key={p.playerId} style={{ ...rowIn(i), display: "flex", alignItems: "center", height: 43, padding: "0 22px 0 18px", borderBottom: on ? "1.5px solid #FF5BB4" : rule, background: on ? K.pink : K.white, color: on ? K.white : K.navy, fontSize: 24 }}>
              <span style={{ ...upper, flex: "0 1 auto" }}>{p.name}</span>
              <span style={{ ...cut, flex: "1 1 0", minWidth: p.state === "out" ? 460 : 90, textAlign: "right", fontSize: 22 }}>{p.state === "out" ? dismissalText(p) : came ? "not out" : ""}</span>
              <span style={{ width: 120, flexShrink: 0, textAlign: "right", fontSize: 31 }}>{came && p.runs}</span>
              <span style={{ width: 84, flexShrink: 0, textAlign: "right", fontSize: 21 }}>{came && p.ballsFaced}</span>
            </div>
          );
        })}
      <Totals team={team} />
    </Frame>
  );
}

const FIGURES = ["Overs", "Runs", "Wkts", "Econ"];

/** Everyone who has bowled for this team, against the other team's innings. */
export function WorldBowlingCard({ team, state, info }: CardProps & { team: TeamDetails }) {
  const other = team.name === state.team1.name ? state.team2 : state.team1;
  const rows = bowlingRows(team, state).slice(0, 11);
  const cell: React.CSSProperties = { width: 130, flexShrink: 0, textAlign: "center" };
  return (
    <Frame info={info} state={state} left={team} right={other} role="ball">
      <div style={{ display: "flex", alignItems: "center", height: 40, paddingLeft: 18, background: K.tab, color: K.white, fontSize: 19, textTransform: "uppercase" }}>
        <span style={{ flex: 1 }}>Bowling</span>
        {FIGURES.map((f) => (
          <span key={f} style={cell}>
            {f}
          </span>
        ))}
      </div>
      {Array.from({ length: Math.max(8, rows.length) }, (_, i) => {
        const p = rows[i];
        const on = !!p && !state.matchComplete && p.playerId === state.currentBowler?.playerId;
        const balls = p ? ballsBowled(p) : 0;
        return (
          <div key={i} style={{ ...rowIn(p ? i : 0), display: "flex", alignItems: "center", height: 48, paddingLeft: 18, borderBottom: on ? "1.5px solid #FF5BB4" : rule, background: on ? K.pink : K.white, color: on ? K.white : K.navy, fontSize: 26 }}>
            <span style={{ ...upper, flex: 1 }}>{p?.name}</span>
            {p &&
              [oversText(balls, 0), p.runsConceded, p.wicketsTaken, ((p.runsConceded * 6) / balls).toFixed(2)].map((v, c) => (
                <span key={c} style={{ ...cell, fontSize: c === 2 ? 33 : 26 }}>
                  {v}
                </span>
              ))}
          </div>
        );
      })}
      <Totals team={other} />
    </Frame>
  );
}

const VERSUS_L = boltEdge(12, 44, 300, 12);
const VERSUS_R = boltEdge(208, 176, 300, 12);

/** Who is playing, where and when: for before the start and the breaks. */
export function WorldMatchBanner({ state, info }: CardProps) {
  const { team1, team2 } = state;
  const when = info ? [fmtDate(info.matchDate), fmt12(info.matchTime)].filter(Boolean).join("  |  ") : "";
  const side = (t: TeamDetails) => (
    <div style={{ flex: 1, minWidth: 0, height: 300, padding: "0 20px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18, color: K.navy }}>
      <span style={{ animation: "worldRise 0.6s ease-out 0.3s backwards" }}>
        <Logo team={t} size={160} />
      </span>
      <span style={{ width: "100%", textAlign: "center", fontSize: t.name.length > 24 ? 28 : 38, lineHeight: 1.1, textTransform: "uppercase", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{t.name}</span>
    </div>
  );
  return (
    <Frame info={info} state={state} left={team1} right={team2} plain>
      <div style={{ display: "flex" }}>
        {side(team1)}
        <div style={{ position: "relative", width: 220, height: 300, flexShrink: 0 }}>
          <svg width="220" height="300" viewBox="0 0 220 300" style={{ position: "absolute", inset: 0 }} aria-hidden>
            <polygon points={between(VERSUS_L, VERSUS_R)} fill={K.navy} />
            <polygon points={strip(VERSUS_L, -10)} fill={K.edge} />
            <polygon points={strip(VERSUS_R, 10)} fill={K.gold} />
          </svg>
          <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: K.white, fontSize: 92 }}>v</span>
        </div>
        {side(team2)}
      </div>
      {when && <div style={{ height: 52, lineHeight: "52px", textAlign: "center", background: K.pink, color: K.white, fontSize: 30, textTransform: "uppercase" }}>{when}</div>}
      <Footer text={matchLine(state) || `${state.totalOvers} overs match`} />
    </Frame>
  );
}

const BAND_L = boltEdge(68, 76, 50, 5);
const BAND_R = boltEdge(W - 68, W - 76, 50, 5);

function Band({ left, right, icon }: { left: string; right: string; icon: "bat" | "ball" }) {
  const Icon = icon === "bat" ? BatIcon : BallIcon;
  const half: React.CSSProperties = { position: "absolute", width: W / 2 - 76, lineHeight: "50px", textAlign: "center" };
  return (
    <div style={{ position: "relative", height: 50, color: K.white, fontSize: 31 }}>
      <svg width={W} height="50" viewBox={`0 0 ${W} 50`} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <polygon points={between(BAND_L, BAND_R)} fill={K.pink} />
        <polygon points={strip(BAND_L, -6)} fill={K.gold} />
        <polygon points={strip(BAND_R, 6)} fill={K.gold} />
        <rect x={W / 2} width="1.5" height="50" fill="#FF7CC2" />
      </svg>
      {/* A team's batting and bowling keep one colour, so the ball icons are the other way round. */}
      <span style={{ position: "absolute", left: 18, top: 9 }}>
        <Icon size={32} color={icon === "bat" ? K.edge : K.gold} />
      </span>
      <span style={{ position: "absolute", right: 18, top: 9 }}>
        <Icon size={32} color={icon === "bat" ? K.gold : K.edge} />
      </span>
      <span style={{ ...half, left: 76 }}>{left}</span>
      <span style={{ ...half, left: W / 2 }}>{right}</span>
    </div>
  );
}

type Line = [name: string, main: string, small: string | number];

function Pairs({ left, right }: { left: Line[]; right: Line[] }) {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} style={{ ...rowIn(i), display: "flex", height: 41, color: K.navy, fontSize: 24 }}>
          {[left[i], right[i]].map((c, side) => (
            <div key={side} style={{ width: "50%", display: "flex", alignItems: "center", paddingLeft: 16, borderBottom: rule, borderLeft: side ? rule : undefined }}>
              <span style={{ ...upper, flex: 1 }}>{c?.[0]}</span>
              <span style={{ width: 116, flexShrink: 0, textAlign: "right", paddingRight: 18, fontSize: 27, whiteSpace: "nowrap" }}>{c?.[1]}</span>
              <span style={{ width: 64, flexShrink: 0, lineHeight: "40px", textAlign: "center", borderLeft: rule, fontSize: 20 }}>{c?.[2]}</span>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

export function WorldSummaryCard({ state, info }: CardProps) {
  const team1First = !state.battingFirst || state.battingFirst.name === state.team1.name;
  const [a, b] = team1First ? [state.team1, state.team2] : [state.team2, state.team1];
  const chased = !state.firstInnings;
  const bats = (t: TeamDetails) =>
    battingRows(t, state)
      .filter((p) => p.state !== "waiting")
      .sort((x, y) => y.runs - x.runs || x.ballsFaced - y.ballsFaced)
      .slice(0, 4)
      .map((p): Line => [p.name, `${p.runs}${p.state === "out" ? "" : "*"}`, p.ballsFaced]);
  const bowls = (t: TeamDetails) =>
    bowlingRows(t, state)
      .slice(0, 4)
      .map((p): Line => [p.name, `${p.wicketsTaken} - ${p.runsConceded}`, oversText(ballsBowled(p), 0)]);
  const overs = (t: TeamDetails) => `${oversText(teamBalls(t), 0)} OVERS`;
  return (
    <Frame info={info} state={state} left={a} right={b}>
      <Band icon="bat" left={`${a.score} - ${a.wickets}`} right={chased ? `${b.score} - ${b.wickets}` : "YET TO BAT"} />
      <Pairs left={bats(a)} right={chased ? bats(b) : []} />
      <Band icon="ball" left={overs(a)} right={chased ? overs(b) : ""} />
      <Pairs left={bowls(b)} right={chased ? bowls(a) : []} />
      <Footer text={matchLine(state)} />
    </Frame>
  );
}

export function WorldLineupsCard({ state, info }: CardProps) {
  const teams = [state.team1, state.team2];
  const n = Math.min(13, Math.max(11, ...teams.map((t) => t.playingXI.length)));
  return (
    <Frame info={info} state={state} left={teams[0]} right={teams[1]}>
      <div style={{ display: "flex", gap: 48, background: K.navy }}>
        {teams.map((t, side) => (
          <div key={side} style={{ flex: 1, minWidth: 0, background: K.white }}>
            {Array.from({ length: n }, (_, i) => {
              const p = t.playingXI[i];
              return (
                <div key={i} style={{ ...rowIn(i), height: 43, display: "flex", alignItems: "center", gap: 10, padding: "0 16px", borderBottom: rule, color: K.navy, fontSize: 26, textTransform: "uppercase" }}>
                  <span style={cut}>{p?.name}</span>
                  {p && t.captainId === p.playerId && <span style={{ color: K.pink, fontSize: 21 }}>(C)</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <Footer text={matchLine(state) || "Playing XI"} />
    </Frame>
  );
}
