// ═══════════════════════════════════════════════════════════
// SHARED TYPES — mirroring MatchState.java exactly
// Used by all overlay bundles (basic, glass, future bundles)
// ═══════════════════════════════════════════════════════════

export interface PlayerDetails {
  playerId: string;
  name: string;
}

export interface WicketDetails {
  dismissalType: string;
  bowlerId: PlayerDetails | null;
  catcherId: PlayerDetails | null;
  runOutMakerId: PlayerDetails | null;
  overNumber: number;
  ballNumber: number;
}

export interface Extras {
  wide: number;
  noBall: number;
  bye: number;
  legBye: number;
  penalty: number;
}

export interface PlayerStats {
  playerId: string;
  name: string;
  role?: string; // "BAT" | "BWL" | "AR" | "WK"
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  wicketDetails: WicketDetails | null;
  overs: number;
  ballsBowled: number;
  runsConceded: number;
  wicketsTaken: number;
  economyRate: number;
}

export interface TeamDetails {
  name: string;
  logoUrl: string | null;
  playingXI: PlayerStats[];
  captainId: string | null;
  score: number;
  wickets: number;
  overs: number;
  ballsPlayed: number;
  extras: Extras | null;
}

export interface MatchState {
  matchId: string;
  team1: TeamDetails;
  team2: TeamDetails;
  tossWinner: string;
  choice: string;
  firstInnings: boolean;
  completedOvers: number;
  totalOvers: number;
  matchComplete: boolean;
  /** Scores level at the end: waiting for the scorer to start a super over (or call it drawn). */
  superOverPending?: boolean;
  superOverActive?: boolean;
  winner: string | null;
  winBy: string | null;
  battingFirst: TeamDetails | null;
  battingSecond: TeamDetails | null;
  currentStriker: PlayerDetails | null;
  currentNonStriker: PlayerDetails | null;
  currentBowler: PlayerDetails | null;
  currentOverBalls: string[];
  innings1BattingOrder?: PlayerStats[];
  innings2BattingOrder?: PlayerStats[];
  team1BowlingOrder?: PlayerStats[];
  team2BowlingOrder?: PlayerStats[];
  innings1Overs?: OverBall[][];
  innings2Overs?: OverBall[][];
  /** Detailed balls of the over in progress, and of the whole match. */
  currentOver?: OverBall[];
  ballHistory?: OverBall[];
}

/** One delivery in a completed over, as the match state sends it (no label of its own). */
export interface OverBall {
  shortBallOutcome?: string;
  runs?: number;
  wide?: boolean;
  noBall?: boolean;
  bye?: boolean;
  legBye?: boolean;
  wicket?: boolean;
  wicketType?: string | null;
  /** Who faced and bowled this ball, and who got out on it. */
  previousStrikerId?: string;
  previousBowlerId?: string;
  outerId?: string | null;
}

/** The backend's short label for a ball: "4", "W", "1W", "WD", "WD1", "NB4", "B2", "LB1", "B1+W". */
export function ballLabel(b?: OverBall | null): string {
  if (!b) return "";
  if (b.shortBallOutcome) return b.shortBallOutcome;
  const r = b.runs ?? 0;
  const w = b.wicket ? "+W" : "";
  if (b.wide) return `WD${r > 0 ? r : ""}${w}`;
  if (b.noBall) return `NB${r > 0 ? r : ""}${w}`;
  if (b.bye) return `B${r}${w}`;
  if (b.legBye) return `LB${r}${w}`;
  if (b.wicket) return r > 0 ? `${r}W` : "W";
  return String(r);
}

/**
 * Balls of the over in progress, or of the over just finished: between overs (and once the innings or match
 * ends) currentOverBalls is empty, so the last over is rebuilt from the innings history.
 */
export function lastOverBalls(s: Pick<MatchState, "currentOverBalls" | "firstInnings" | "innings1Overs" | "innings2Overs">): string[] {
  if (s.currentOverBalls?.length) return s.currentOverBalls;
  const over = (s.firstInnings ? s.innings1Overs : s.innings2Overs)?.slice(-1)?.[0];
  return over?.map(ballLabel) ?? [];
}

export interface MatchInfo {
  id: string;
  venue: string;
  matchDate: string;
  matchTime: string;
  stage: string | null;
  overs: number;
  tournamentName: string | null;
  team1: { name: string; logoPath: string | null };
  team2: { name: string; logoPath: string | null };
}

export type BannerType =
  | "none"
  | "main"
  | "playingXI_bat_team1"
  | "playingXI_bat_team2"
  | "playingXI_bowl_team1"
  | "playingXI_bowl_team2"
  | "playingXI_combined"
  | "score"
  | "summary"
  | string;
