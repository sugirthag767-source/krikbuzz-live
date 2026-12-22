export type UserRole = "fan" | "admin";

export interface User {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

export interface ScoreboardSnapshot {
  matchId: string;
  cycle: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  oversPerInnings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    total: number;
  };
  fours: number;
  sixes: number;
  target: number | null;
  firstInnings: {
    team: string;
    runs: number;
    wickets: number;
    overs: string;
  } | null;
  currentOverNumber: number;
  currentOverStarted: boolean;
  openOverForPrediction: number | null;
  topBatter: { name: string; runs: number; balls: number } | null;
  topBowler: { name: string; wickets: number; runs: number; balls: number } | null;
  lastSeq: number;
  inningsComplete: boolean;
  matchSummary: string | null;
}

export interface MatchInfo {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  shortA: string;
  shortB: string;
  oversPerInnings: number;
  status: string;
}

export interface BallEvent {
  type: "ball";
  seq: number;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  overLabel: string;
  isLegal: boolean;
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  runs: number;
  extraType: "wide" | "noball" | "bye" | null;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string | null;
  chip: string;
  createdAt: string;
  scoreboard?: ScoreboardSnapshot;
}

export type PredictionBucket = "0-5" | "6-10" | "11+";

export interface PredictionRecord {
  id: number;
  matchId: string;
  userId: number;
  cycle: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  status: "pending" | "scored";
  createdAt: string;
  scoredAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  name: string;
  points: number;
  predictions: number;
  exactHits: number;
  adjacentHits: number;
}

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: number;
  userName: string;
  text: string;
  createdAt: string;
}

export interface InningsSummary {
  cycle: number;
  innings: number;
  highlights: string[];
}

export type ActiveTab = "live" | "predict" | "board" | "chat" | "ask";
