"use client";

/** World T20 score bar, Lite: the flat serif version of the strip, 1900×98, without boundary animations. */
import { MatchState, lastOverBalls } from "../types";
import { getBatTeam, getBowlTeam, oversText, teamBalls, teamCodes } from "../helpers";
import { TargetTab } from "../TargetTab";
import { BatIcon, K, Logo, Ticker, WORLD_CSS, between, boltEdge, matchLine, onField, serif, strip } from "./shared";
import { OverDots } from "./WorldScoreBar";

const W = 1900;
const H = 98;
const LEFT_A = boltEdge(208, 194, H, 7);
const LEFT_B = boltEdge(612, 624, H, 7);
const RIGHT_A = boltEdge(1184, 1170, H, 7);
const RIGHT_B = boltEdge(1690, 1702, H, 7);

const name: React.CSSProperties = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textTransform: "uppercase", fontSize: 28 };
const box: React.CSSProperties = { position: "absolute", display: "flex", alignItems: "center", justifyContent: "center" };

export function WorldLiteScoreBar({ state }: { state: MatchState }) {
  const bat = getBatTeam(state);
  const bowl = getBowlTeam(state);
  const { striker, nonStriker, bowler } = onField(state);
  const [codeBowl, codeBat] = teamCodes(bowl.name, bat.name);

  return (
    <div className={serif.className} style={{ position: "absolute", left: 10, bottom: 24, width: W, height: H, zIndex: 101, color: K.white, fontWeight: 700, animation: "worldFade 0.4s ease-out both" }}>
      <style>{WORLD_CSS}</style>
      <TargetTab state={state} target={bowl.score + 1} bg={K.navy} labelColor={K.white} color={K.yellow} />
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <rect width={W} height={H} fill={K.white} />
        <polygon points={between(LEFT_A, LEFT_B)} fill={K.navy} />
        <polygon points={between(RIGHT_A, RIGHT_B)} fill={K.navy} />
        <polygon points={strip(LEFT_A, -10)} fill={K.edge} />
        <polygon points={strip(LEFT_B, 10)} fill={K.edge} />
        <polygon points={strip(RIGHT_A, -10)} fill={K.edge} />
        <polygon points={strip(RIGHT_B, 10)} fill={K.edge} />
      </svg>
      <div style={{ ...box, left: 0, top: 0, width: 190, height: H }}>
        <Logo team={bat} size={76} />
      </div>
      <div style={{ ...box, right: 0, top: 0, width: 190, height: H }}>
        <Logo team={bowl} size={76} />
      </div>

      {[striker, nonStriker].map(
        (p, i) =>
          p && (
            <div key={i} style={{ position: "absolute", left: 216, top: 5 + i * 44, width: 382, height: 44, display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 26, flexShrink: 0 }}>{i === 0 && <BatIcon size={26} color={K.cyan} />}</span>
              <span style={{ ...name, flex: 1 }}>{p.name}</span>
              <span key={p.runs} style={{ flexShrink: 0, textAlign: "right", fontSize: 32, color: K.yellow, animation: "worldPop 0.4s ease-out both" }}>{p.runs}</span>
              <span style={{ flexShrink: 0, minWidth: 28, textAlign: "right", fontSize: 23, color: K.yellow }}>{p.ballsFaced}</span>
            </div>
          ),
      )}

      <div style={{ ...box, alignItems: "baseline", left: 640, top: 2, width: 208, height: 56, gap: 7, color: K.ink, lineHeight: "56px" }}>
        <span style={{ fontSize: 30 }}>{codeBowl}</span>
        <span style={{ fontSize: 23 }}>v</span>
        <span style={{ fontSize: 40 }}>{codeBat}</span>
      </div>
      <div key={bat.score * 100 + bat.wickets} style={{ ...box, animation: "worldPop 0.45s ease-out both", left: 854, top: 6, width: 160, height: 50, borderRadius: 7, background: K.pink, fontSize: 39 }}>
        {bat.score}-{bat.wickets}
      </div>
      <div style={{ ...box, left: 1018, top: 2, width: 146, height: 56, color: K.ink, fontSize: 32, whiteSpace: "nowrap" }}>{oversText(teamBalls(bat), state.totalOvers)}</div>
      <Ticker text={matchLine(state).toUpperCase()} max={32} style={{ position: "absolute", left: 648, top: 58, width: 500, color: K.ink, fontSize: 25, lineHeight: "36px" }} />

      <div style={{ position: "absolute", left: 1200, top: 3, width: 470, height: 44, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
        <span style={name}>{bowler?.name}</span>
        {bowler && (
          <span style={{ flexShrink: 0, color: K.yellow, fontSize: 32, whiteSpace: "nowrap" }}>
            {bowler.wickets} - {bowler.runs}
            <span style={{ fontSize: 22, marginLeft: 8 }}>{oversText(bowler.balls, 0)}</span>
          </span>
        )}
      </div>
      <div style={{ position: "absolute", left: 1200, top: 50 }}>
        <OverDots balls={lastOverBalls(state)} size={39} six={{ bg: K.yellow, fg: K.ink }} />
      </div>
    </div>
  );
}
