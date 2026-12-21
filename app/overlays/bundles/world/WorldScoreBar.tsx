"use client";

/**
 * World T20 score bar: white arrow-ended strip with navy panels and lightning edges, 1900×120 at the bottom of the
 * 1920×1080 canvas. In a chase the tab shows the target and the right panel takes turns between the equation and
 * the bowler. A four, six or wicket takes over the whole strip for a moment.
 */
import { MatchState, lastOverBalls } from "../types";
import { ballsLeft, getBatTeam, getBowlTeam, oversText, runRate, teamBalls, teamCodes } from "../helpers";
import { isChase } from "../TargetTab";
import { Burst, ballKind, useBallBurst } from "../aero/AeroProScoreBar";
import { BatIcon, K, Logo, Ticker, WORLD_CSS, between, boltEdge, cond, matchLine, onField, shift, strip, useAlternate, wide } from "./shared";

const W = 1900;
const H = 120;
const BODY = "36,0 1864,0 1900,58 1876,120 24,120 0,58";

const LEFT_A = boltEdge(206, 170, H);
const LEFT_B = boltEdge(612, 654, H);
const RIGHT_A = boltEdge(1226, 1184, H);
const RIGHT_B = boltEdge(1676, 1722, H);

const cut: React.CSSProperties = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const name: React.CSSProperties = { ...cut, color: K.white, fontSize: 31, fontWeight: 700, fontStyle: "italic", textTransform: "uppercase", paddingRight: 4 };
const centre: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center" };

const BALL: Record<ReturnType<typeof ballKind>, { bg: string; fg: string }> = {
  dot: { bg: "transparent", fg: K.white },
  run: { bg: K.white, fg: K.ink },
  four: { bg: K.cyan, fg: K.ink },
  six: { bg: K.pinkHot, fg: K.white },
  wicket: { bg: "#E5141E", fg: K.white },
  extra: { bg: "#C9D4F2", fg: K.ink },
};

/** The over as circles, with empty rings for the balls to come. */
export function OverDots({ balls, size, six }: { balls: string[]; size: number; six?: { bg: string; fg: string } }) {
  // Wides and no-balls can stretch an over: keep the latest 9 so the row fits.
  const shown = balls.slice(-9);
  const long = shown.length > 7;
  const d = long ? size - 5 : size;
  return (
    <div style={{ display: "flex", gap: long ? 6 : 11 }}>
      {shown.map((b, i) => {
        const kind = ballKind(b);
        const c = kind === "six" && six ? six : BALL[kind];
        return (
          <span
            key={`${balls.length - shown.length + i}-${b}`}
            style={{
              ...centre,
              width: d,
              height: d,
              borderRadius: "50%",
              flexShrink: 0,
              background: c.bg,
              color: c.fg,
              border: kind === "dot" ? `2.5px solid ${K.white}` : undefined,
              fontWeight: 800,
              fontSize: d * (b.length > 3 ? 0.32 : b.length > 1 ? 0.42 : 0.66),
              animation: i === shown.length - 1 ? "worldPop 0.4s ease-out both" : undefined,
            }}
          >
            {kind === "dot" ? <i style={{ width: d * 0.5, height: d * 0.5, borderRadius: "50%", background: K.white }} /> : b}
          </span>
        );
      })}
      {Array.from({ length: Math.max(0, 6 - shown.length) }, (_, i) => (
        <span key={`e${i}`} style={{ width: d, height: d, borderRadius: "50%", border: "2.5px solid rgba(255,255,255,0.85)" }} />
      ))}
    </div>
  );
}

function Batter({ p, striker, top }: { p: ReturnType<typeof onField>["striker"]; striker: boolean; top: number }) {
  if (!p) return null;
  return (
    <div style={{ position: "absolute", left: 226, top, width: striker ? 384 : 398, height: 56, display: "flex", alignItems: "center", gap: 12 }}>
      <span style={{ width: 28, flexShrink: 0 }}>{striker && <BatIcon size={28} color={K.cyan} />}</span>
      <span key={p.name} style={{ ...name, flex: 1, animation: "worldName 0.45s ease-out both" }}>
        {p.name}
      </span>
      <span style={{ flexShrink: 0, color: K.yellow, fontWeight: 700 }}>
        <span key={p.runs} style={{ display: "inline-block", fontSize: 34, animation: "worldPop 0.4s ease-out both" }}>
          {p.runs}
        </span>
        <span style={{ fontSize: 21, marginLeft: 8 }}>{p.ballsFaced}</span>
      </span>
    </div>
  );
}

/** x, y, scale and shape of the shards behind a takeover: 0 is a lightning cut, 1 a slanted block. */
const SHARDS = [
  [130, 58, 1, 1],
  [430, -6, 0.9, 0],
  [640, 62, 0.9, 1],
  [980, -4, 1.1, 0],
  [1160, 56, 1, 1],
  [1330, 10, 0.8, 0],
  [1530, -8, 1.2, 0],
  [1700, 60, 1, 1],
];
/** Small chips that drift the other way. */
const SPARKS = [90, 250, 400, 590, 720, 1080, 1240, 1420, 1560, 1650, 1790, 1880];

/** Four, six or wicket: the strip fades to navy, a light sweeps across twice, and the score fades back through. */
function Takeover({ b }: { b: Burst }) {
  const out = b.kind === "wicket";
  // The hook clears a burst after 3.0 / 3.6 / 4.3 s.
  const ms = b.kind === "four" ? 3000 : b.kind === "six" ? 3600 : 4300;
  return (
    <div style={{ position: "absolute", inset: 0, animation: `worldTakeover ${ms}ms ease-in-out both` }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <defs>
          <linearGradient id="worldTakeover" x1="0" x2="1">
            <stop offset="0" stopColor={out ? "#7A0428" : "#04207A"} />
            <stop offset="0.5" stopColor={out ? "#9C0A2E" : "#0A1450"} />
            <stop offset="1" stopColor={out ? "#3B0418" : "#38354A"} />
          </linearGradient>
          <linearGradient id="worldSweep" x1="0" x2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="0.6" stopColor="#FFFFFF" stopOpacity="0.34" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <clipPath id="worldTakeoverClip">
            <polygon points="70,0 1830,0 1870,58 1840,120 60,120 30,58" />
          </clipPath>
        </defs>
        <polygon points={BODY} fill={K.white} />
        <g clipPath="url(#worldTakeoverClip)">
          <rect width={W} height={H} fill="url(#worldTakeover)" />
          {SHARDS.map(([x, y, s, block], i) => (
            <g key={x} style={{ animation: `worldShard ${ms}ms linear both` }}>
              <polygon
                transform={`translate(${x} ${y}) scale(${s})`}
                points={block ? "34,0 104,0 70,62 0,62" : "96,0 118,0 74,38 104,38 0,92 48,48 22,48"}
                fill="#C6CCEB"
                opacity={0.2 + (i % 3) * 0.08}
              />
            </g>
          ))}
          {SPARKS.map((x, i) => (
            <g key={x} style={{ animation: `worldSpark ${ms}ms linear both` }}>
              <polygon transform={`translate(${x} ${18 + ((i * 37) % 84)})`} points="0,0 9,-7 6,9" fill="#FFFFFF" opacity="0.5" />
            </g>
          ))}
          <g style={{ animation: "worldSweep 1500ms linear infinite" }}>
            <polygon points="90,0 380,0 290,120 0,120" fill="url(#worldSweep)" />
          </g>
        </g>
      </svg>
      <div style={{ ...centre, position: "absolute", inset: 0, flexDirection: "column", color: K.white, textTransform: "uppercase", animation: `worldWord ${ms}ms ease-in both` }}>
        <span style={{ fontSize: out ? 54 : 78, lineHeight: 1, fontWeight: 800, letterSpacing: "0.05em" }}>{b.kind}</span>
        {out && (
          <span style={{ ...cut, marginTop: 6, maxWidth: 1500, fontSize: 28, fontWeight: 700 }}>
            {b.name} <b style={{ color: K.yellow, margin: "0 10px" }}>{b.line}</b>
            <span style={{ textTransform: "none" }}>{b.detail}</span>
          </span>
        )}
      </div>
    </div>
  );
}

function tabText(s: MatchState, target: number) {
  if (s.matchComplete) return "Result";
  if (s.superOverPending) return "Match tied";
  if (s.superOverActive) return "Super over";
  return s.firstInnings ? "1st innings" : `Target - ${target}`;
}

export function WorldScoreBar({ state }: { state: MatchState }) {
  const burst = useBallBurst(state);
  const bat = getBatTeam(state);
  const bowl = getBowlTeam(state);
  const chase = isChase(state);
  const showEquation = useAlternate(chase, 9000);
  const { striker, nonStriker, bowler } = onField(state);
  const [codeBowl, codeBat] = teamCodes(bowl.name, bat.name);
  const target = bowl.score + 1;
  // First innings: the toss, then the run rate.
  const balls = teamBalls(bat);
  const showRate = !useAlternate(state.firstInnings, 12000) && state.firstInnings && !state.matchComplete && balls > 0;
  const line = showRate ? `Run rate ${runRate(bat).toFixed(2)}` : matchLine(state, false);
  // Each team keeps its own edge colour, whichever panel it is in.
  const first = bat.name === state.team1.name;
  const edgeL = first ? K.edge : K.gold;
  const edgeR = first ? K.gold : K.edge;
  const score = `${bat.score}-${bat.wickets}`;

  return (
    <div
      className={cond.className}
      style={{ position: "absolute", left: 10, bottom: 22, width: W, height: H, zIndex: 101, animation: "worldOpen 0.7s cubic-bezier(0.2,0.8,0.2,1) backwards", filter: "drop-shadow(0 10px 18px rgba(0,0,0,0.4))" }}
    >
      <style>{WORLD_CSS}</style>

      {/* Tab: innings, target or result */}
      <div style={{ animation: "worldTabUp 0.45s ease-out 0.45s backwards" }}>
      <svg width="330" height="52" viewBox="0 0 330 52" style={{ position: "absolute", left: 785, top: -50 }} aria-hidden>
        <defs>
          <linearGradient id="worldTab" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5E12A0" />
            <stop offset="1" stopColor="#23043F" />
          </linearGradient>
        </defs>
        <polygon points="0,52 14,30 40,18 290,18 316,30 330,52" fill={K.magenta} />
        <polygon points="14,52 42,6 50,2 280,2 288,6 316,52" fill="url(#worldTab)" stroke={K.pinkHot} strokeWidth="2.5" />
      </svg>
      <div style={{ ...centre, position: "absolute", left: 785, top: -46, width: 330, height: 46, color: K.white, fontSize: 28, fontWeight: 700, textTransform: "uppercase" }}>{tabText(state, target)}</div>
      </div>

      <svg width={W} height={H + 10} viewBox={`0 0 ${W} ${H + 10}`} style={{ position: "absolute", left: 0, top: 0 }} aria-hidden>
        <defs>
          <linearGradient id="worldBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#E3E4EE" />
          </linearGradient>
          <linearGradient id="worldNavy" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={K.blue} />
            <stop offset="0.55" stopColor="#052478" />
            <stop offset="1" stopColor={K.navyDeep} />
          </linearGradient>
          <linearGradient id="worldLine" x1="0" x2="1">
            <stop offset="0" stopColor={K.magenta} />
            <stop offset="0.5" stopColor="#E45CD0" />
            <stop offset="1" stopColor={K.magenta} />
          </linearGradient>
          <linearGradient id="worldGlint" x1="0" x2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.85" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="worldSheen" x1="0" x2="1">
            <stop offset="0" stopColor="#BFE0FF" stopOpacity="0" />
            <stop offset="0.6" stopColor="#BFE0FF" stopOpacity="0.4" />
            <stop offset="1" stopColor="#BFE0FF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="worldSpark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="0.7" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <clipPath id="worldEdges">
            <polygon points={strip(LEFT_A, -13)} />
            <polygon points={strip(LEFT_B, 13)} />
            <polygon points={strip(RIGHT_A, -13)} />
            <polygon points={strip(RIGHT_B, 13)} />
          </clipPath>
          <clipPath id="worldUnder">
            <polygon points="24,120 1876,120 1862,129 38,129" />
          </clipPath>
          <clipPath id="worldPanel0">
            <polygon points={between(LEFT_A, LEFT_B)} />
          </clipPath>
          <clipPath id="worldPanel1">
            <polygon points={between(RIGHT_A, RIGHT_B)} />
          </clipPath>
        </defs>
        <polygon points="10,86 1890,86 1876,120 1862,129 38,129 24,120" fill="url(#worldLine)" />
        <g clipPath="url(#worldUnder)">
          <rect y="118" width="500" height="12" fill="url(#worldGlint)" style={{ animation: "worldGlint 5s linear infinite" }} />
        </g>
        <polygon points={BODY} fill="url(#worldBody)" />
        {[170, 1184].map((x, i) => (
          <g key={x} clipPath={`url(#worldPanel${i})`}>
            <rect x={x} width="560" height={H} fill="url(#worldNavy)" />
            <polygon points={`${x + 60},120 ${x + 190},0 ${x + 250},0 ${x + 120},120`} fill="#3D7BE0" opacity="0.22" />
            <polygon points={`${x + 300},120 ${x + 430},0 ${x + 520},0 ${x + 390},120`} fill="#3D7BE0" opacity="0.16" />
            <rect x={x} width="560" height="2.5" fill="#59D3F5" />
            {/* Light crossing the panel every few seconds, the right one just after the left */}
            <g style={{ animation: `worldSheen 7s ease-in-out ${1.2 + i * 0.7}s infinite backwards` }}>
              <polygon points={`${x + 90},0 ${x + 230},0 ${x + 140},120 ${x},120`} fill="url(#worldSheen)" />
            </g>
          </g>
        ))}
        <polygon points={strip(LEFT_A, -13)} fill={edgeL} />
        <polygon points={strip(LEFT_B, 13)} fill={edgeL} />
        <polygon points={strip(RIGHT_A, -13)} fill={edgeR} />
        <polygon points={strip(RIGHT_B, 13)} fill={edgeR} />
        <polygon points={strip(shift(LEFT_B, 13), 3)} fill={K.white} />
        <g clipPath="url(#worldEdges)">
          <rect width={W} height="60" fill="url(#worldSpark)" style={{ animation: "worldBolt 3.5s ease-in 1.2s infinite backwards" }} />
        </g>
        <polygon points="700,84 708,84 722,112 714,112" fill={K.pink} />
        <polygon points="1146,84 1154,84 1140,112 1132,112" fill={K.pink} />
      </svg>

      <div style={{ ...centre, position: "absolute", left: 40, top: 14, width: 124, height: 92 }}>
        <Logo team={bat} size={80} />
      </div>
      <div style={{ ...centre, position: "absolute", left: 1738, top: 14, width: 124, height: 92 }}>
        <Logo team={bowl} size={80} />
      </div>

      <Batter p={striker} striker top={3} />
      <Batter p={nonStriker} striker={false} top={60} />

      {/* Teams, score and overs */}
      <div className={wide.className} style={{ ...centre, position: "absolute", left: 658, top: 0, width: 172, height: 74, gap: 7, color: K.ink, fontWeight: 800, fontSize: 26 }}>
        <span>{codeBowl}</span>
        <span style={{ fontSize: 21 }}>v</span>
        <span>{codeBat}</span>
      </div>
      <div
        key={score}
        className={wide.className}
        style={{
          ...centre,
          position: "absolute",
          left: 835,
          top: 1,
          width: 224,
          height: 70,
          background: `linear-gradient(180deg, ${K.pinkHot} 0%, #C70682 100%)`,
          clipPath: "polygon(0 8%, 3% 0, 97% 0, 100% 8%, 95% 90%, 91% 100%, 9% 100%, 5% 90%)",
          color: K.white,
          fontWeight: 900,
          fontSize: score.length > 5 ? 46 : 52,
          letterSpacing: "-0.02em",
          animation: "worldPop 0.45s ease-out both",
        }}
      >
        {score}
        <i style={{ position: "absolute", left: 0, top: 0, width: 90, height: "100%", background: "linear-gradient(100deg, transparent, rgba(255,255,255,0.55), transparent)", animation: "worldSheen 7s ease-in-out 1.6s infinite backwards" }} />
      </div>
      <div style={{ ...centre, position: "absolute", left: 1062, top: 0, width: 138, height: 74, color: K.ink, fontSize: 33, fontWeight: 700, whiteSpace: "nowrap" }}>
        {oversText(balls, state.totalOvers)}
      </div>
      <Ticker
        key={showRate ? "rate" : "line"}
        text={line.toUpperCase()}
        max={34}
        style={{ position: "absolute", left: 728, top: 77, width: 398, color: K.ink, fontSize: 28, fontWeight: 700, lineHeight: "42px", animation: "worldFade 0.5s both" }}
      />

      {/* The equation, or the bowler and this over */}
      {showEquation ? (
        <div key="equation" style={{ position: "absolute", left: 1246, top: 4, width: 416, height: 112, display: "flex", justifyContent: "space-around", color: K.white, textAlign: "center", animation: "worldRise 0.5s ease-out both" }}>
          {[
            [Math.max(0, target - bat.score), "Runs to win"],
            [ballsLeft(state.totalOvers, bat), "Balls left"],
          ].map(([n, label]) => (
            <div key={label}>
              <div key={n} style={{ fontSize: 68, fontWeight: 700, lineHeight: "74px", animation: "worldPop 0.45s ease-out both" }}>
                {n}
              </div>
              <div style={{ fontSize: 24, fontWeight: 700, lineHeight: "30px", textTransform: "uppercase" }}>{label}</div>
            </div>
          ))}
        </div>
      ) : (
        <div key="bowler" style={{ position: "absolute", left: 1240, top: 3, width: 420, animation: "worldRise 0.5s ease-out both" }}>
          <div style={{ height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
            <span key={bowler?.name} style={{ ...name, animation: "worldName 0.45s ease-out both" }}>
              {bowler?.name}
            </span>
            {bowler && (
              <span style={{ flexShrink: 0, color: K.yellow, fontSize: 33, fontWeight: 700, whiteSpace: "nowrap" }}>
                {bowler.wickets} - {bowler.runs}
                <span style={{ fontSize: 21, marginLeft: 8 }}>{oversText(bowler.balls, 0)}</span>
              </span>
            )}
          </div>
          <div style={{ marginTop: 9 }}>
            <OverDots balls={lastOverBalls(state)} size={35} />
          </div>
        </div>
      )}

      {burst && <Takeover key={burst.id} b={burst} />}
    </div>
  );
}
