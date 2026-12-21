"use client";

/**
 * Everything of the IPL 3D bundle behind one component, given the active banner. It stays mounted while other
 * banners are on, so that a graphic can play its exit before the next one comes in, and the score bar does not
 * leave when only the card beside it changes.
 */
import { useEffect, useState } from "react";
import { MatchInfo, MatchState } from "../types";
import { IPL3D_CSS, Leaving, sans } from "./shared";
import { Ipl3dBar } from "./Bar";
import { Ipl3dBattingCard, Ipl3dBowlingCard, Ipl3dLineupsCard, Ipl3dMiniBatting, Ipl3dMiniBowling, Ipl3dPlayerCards, Ipl3dSummaryCard } from "./Cards";
import { Ipl3dBatterLower, Ipl3dBowlerLower, Ipl3dNeedPanel, Ipl3dPartnership, Ipl3dWicketLower } from "./LowerThirds";

const WITH_BAR = ["ipl3d_score", "ipl3d_players", "ipl3d_mini_bat", "ipl3d_mini_bowl"];
const EXIT_MS = 440;

function Graphic({ banner, state, info }: { banner: string; state: MatchState; info: MatchInfo }) {
  switch (banner) {
    case "ipl3d_players":
      return <Ipl3dPlayerCards state={state} />;
    case "ipl3d_mini_bat":
      return <Ipl3dMiniBatting state={state} />;
    case "ipl3d_mini_bowl":
      return <Ipl3dMiniBowling state={state} />;
    case "ipl3d_bat_team1":
      return <Ipl3dBattingCard team={state.team1} state={state} info={info} />;
    case "ipl3d_bat_team2":
      return <Ipl3dBattingCard team={state.team2} state={state} info={info} />;
    case "ipl3d_bowl_team1":
      return <Ipl3dBowlingCard team={state.team1} state={state} info={info} />;
    case "ipl3d_bowl_team2":
      return <Ipl3dBowlingCard team={state.team2} state={state} info={info} />;
    case "ipl3d_summary":
      return <Ipl3dSummaryCard state={state} info={info} />;
    case "ipl3d_xi_combined":
      return <Ipl3dLineupsCard state={state} info={info} />;
    case "ipl3d_wicket":
      return <Ipl3dWicketLower state={state} />;
    case "ipl3d_striker":
      return <Ipl3dBatterLower state={state} end="striker" />;
    case "ipl3d_nonstriker":
      return <Ipl3dBatterLower state={state} end="nonStriker" />;
    case "ipl3d_bowler":
      return <Ipl3dBowlerLower state={state} />;
    case "ipl3d_need":
      return <Ipl3dNeedPanel state={state} info={info} />;
    case "ipl3d_partnership":
      return <Ipl3dPartnership state={state} />;
    default:
      return null;
  }
}

export function Ipl3dOverlay({ banner, state, info }: { banner: string; state: MatchState; info: MatchInfo }) {
  const wanted = banner.startsWith("ipl3d_") ? banner : "none";
  const [shown, setShown] = useState(wanted);
  const leaving = wanted !== shown;

  useEffect(() => {
    if (!leaving) return;
    const id = setTimeout(() => setShown(wanted), shown === "none" ? 0 : EXIT_MS);
    return () => clearTimeout(id);
  }, [leaving, wanted, shown]);

  if (shown === "none") return null;
  return (
    <div className={sans.className} style={{ position: "absolute", inset: 0 }}>
      <style>{IPL3D_CSS}</style>
      <Leaving.Provider value={leaving}>
        <Graphic key={shown} banner={shown} state={state} info={info} />
      </Leaving.Provider>
      {WITH_BAR.includes(shown) && (
        <Leaving.Provider value={leaving && !WITH_BAR.includes(wanted)}>
          <Ipl3dBar state={state} info={info} />
        </Leaving.Provider>
      )}
    </div>
  );
}
