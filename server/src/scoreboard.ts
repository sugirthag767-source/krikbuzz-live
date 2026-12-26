import type { DbInstance } from "./db.js";

export type ExtraType = "wide" | "noball" | "bye" | null;

export interface BallRecord {
  seq: number;
  match_id: string;
  cycle: number;
  innings: number;
  over_num: number;
  ball_in_over: number;
  is_legal: number;
  bat_runs: number;
  extra_runs: number;
  total_runs: number;
  extra_type: ExtraType;
  is_wicket: number;
  wicket_type: string | null;
  batter: string;
  bowler: string;
  commentary: string | null;
  created_at: string;
}

export interface BallEvent {
  type: "ball";
  seq: number;
  emittedAt?: number;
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
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string | null;
  chip: string;
  createdAt: string;
  scoreboard?: ScoreboardSnapshot;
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
  nextPredictableOver: number | null;
  openOverForPrediction: number | null;
  topBatter: { name: string; runs: number; balls: number } | null;
  topBowler: { name: string; wickets: number; runs: number; balls: number } | null;
  lastSeq: number;
  inningsComplete: boolean;
  matchSummary: string | null;
}

export interface SimpleBallInput {
  isLegal: boolean;
  batRuns?: number;
  extraRuns?: number;
  totalRuns?: number;
  extraType?: ExtraType;
  isWicket?: boolean;
}

export interface SimpleScoreboard {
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
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const rem = safeBalls % 6;
  return `${completedOvers}.${rem}`;
}

export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  const rate = (runs * 6) / legalBalls;
  return Math.round(rate * 100) / 100;
}

export function getBallChip(ball: {
  is_wicket: number;
  extra_type: ExtraType;
  bat_runs: number;
  total_runs: number;
}): string {
  if (ball.is_wicket === 1) return "W";
  if (ball.extra_type === "wide") return ball.total_runs > 1 ? `${ball.total_runs}Wd` : "Wd";
  if (ball.extra_type === "noball") return ball.bat_runs > 0 ? `Nb+${ball.bat_runs}` : "Nb";
  if (ball.extra_type === "bye") return `${ball.total_runs}B`;
  return String(ball.bat_runs);
}

/**
 * Pure scoreboard maths function (easy to unit test).
 * Wides and no-balls add runs but are NOT legal balls.
 * Byes add runs and ARE legal balls.
 * Wickets increment wicket count and are legal balls (unless specified otherwise).
 */
export function calculateScoreboard(balls: SimpleBallInput[]): SimpleScoreboard {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let fours = 0;
  let sixes = 0;

  for (const ball of balls) {
    const batRuns = ball.batRuns ?? 0;
    const extraRuns = ball.extraRuns ?? 0;
    const totalRuns = ball.totalRuns ?? batRuns + extraRuns;
    runs += totalRuns;

    if (ball.extraType === "wide") {
      wides += extraRuns || totalRuns;
    } else if (ball.extraType === "noball") {
      noBalls += extraRuns || 1;
    } else if (ball.extraType === "bye") {
      byes += extraRuns || totalRuns;
    }

    if (ball.extraType !== "wide" && ball.extraType !== "noball") {
      if (batRuns === 4) fours += 1;
      if (batRuns === 6) sixes += 1;
    } else if (ball.extraType === "noball") {
      if (batRuns === 4) fours += 1;
      if (batRuns === 6) sixes += 1;
    }

    if (ball.isWicket) {
      wickets += 1;
    }

    const countsAsLegal =
      ball.extraType === "wide" || ball.extraType === "noball"
        ? false
        : Boolean(ball.isLegal);

    if (countsAsLegal) {
      legalBalls += 1;
    }
  }

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
    extras: {
      wides,
      noBalls,
      byes,
      total: wides + noBalls + byes,
    },
    fours,
    sixes,
  };
}

export function ballRecordToEvent(row: BallRecord, scoreboard?: ScoreboardSnapshot): BallEvent {
  const overIndex = Math.max(0, row.over_num - 1);
  const overLabel =
    row.is_legal === 1
      ? `${overIndex}.${row.ball_in_over}`
      : `${overIndex}.${Math.max(0, row.ball_in_over)}*`;

  return {
    type: "ball",
    seq: row.seq,
    matchId: row.match_id,
    cycle: row.cycle,
    innings: row.innings,
    over: row.over_num,
    ballInOver: row.ball_in_over,
    overLabel,
    isLegal: row.is_legal === 1,
    batRuns: row.bat_runs,
    extraRuns: row.extra_runs,
    totalRuns: row.total_runs,
    runs: row.total_runs,
    extraType: row.extra_type,
    isWicket: row.is_wicket === 1,
    wicketType: row.wicket_type,
    batter: row.batter,
    bowler: row.bowler,
    commentary: row.commentary,
    chip: getBallChip(row),
    createdAt: row.created_at,
    scoreboard,
  };
}

export function computeMatchScoreboard(db: DbInstance, matchId: string): ScoreboardSnapshot | null {
  const match = db
    .prepare(
      "SELECT id, team_a, team_b, overs_per_innings, current_cycle, current_innings, batting_team, bowling_team FROM matches WHERE id = ?"
    )
    .get(matchId) as
    | {
        id: string;
        team_a: string;
        team_b: string;
        overs_per_innings: number;
        current_cycle: number;
        current_innings: number;
        batting_team: string;
        bowling_team: string;
      }
    | undefined;

  if (!match) return null;

  const balls = db
    .prepare(
      "SELECT * FROM balls WHERE match_id = ? AND cycle = ? AND innings = ? ORDER BY seq ASC"
    )
    .all(matchId, match.current_cycle, match.current_innings) as BallRecord[];

  const calc = calculateScoreboard(
    balls.map((b) => ({
      isLegal: b.is_legal === 1,
      batRuns: b.bat_runs,
      extraRuns: b.extra_runs,
      totalRuns: b.total_runs,
      extraType: b.extra_type,
      isWicket: b.is_wicket === 1,
    }))
  );

  // Top batter (SQL aggregation)
  const topBatterRow = db
    .prepare(
      `SELECT batter AS name,
              SUM(CASE WHEN extra_type IN ('wide', 'bye') THEN 0 ELSE bat_runs END) AS runs,
              SUM(CASE WHEN extra_type = 'wide' THEN 0 ELSE 1 END) AS balls
       FROM balls
       WHERE match_id = ? AND cycle = ? AND innings = ?
       GROUP BY batter
       ORDER BY runs DESC, balls ASC
       LIMIT 1`
    )
    .get(matchId, match.current_cycle, match.current_innings) as
    | { name: string; runs: number; balls: number }
    | undefined;

  // Top bowler (SQL aggregation)
  const topBowlerRow = db
    .prepare(
      `SELECT bowler AS name,
              SUM(CASE WHEN is_wicket = 1 THEN 1 ELSE 0 END) AS wickets,
              SUM(CASE WHEN extra_type = 'bye' THEN 0 ELSE total_runs END) AS runs,
              SUM(CASE WHEN is_legal = 1 THEN 1 ELSE 0 END) AS balls
       FROM balls
       WHERE match_id = ? AND cycle = ? AND innings = ?
       GROUP BY bowler
       ORDER BY wickets DESC, runs ASC
       LIMIT 1`
    )
    .get(matchId, match.current_cycle, match.current_innings) as
    | { name: string; wickets: number; runs: number; balls: number }
    | undefined;

  // First innings summary when in innings 2
  let firstInnings: ScoreboardSnapshot["firstInnings"] = null;
  let target: number | null = null;
  if (match.current_innings === 2) {
    const firstBalls = db
      .prepare(
        "SELECT * FROM balls WHERE match_id = ? AND cycle = ? AND innings = 1 ORDER BY seq ASC"
      )
      .all(matchId, match.current_cycle) as BallRecord[];
    if (firstBalls.length > 0) {
      const fCalc = calculateScoreboard(
        firstBalls.map((b) => ({
          isLegal: b.is_legal === 1,
          batRuns: b.bat_runs,
          extraRuns: b.extra_runs,
          totalRuns: b.total_runs,
          extraType: b.extra_type,
          isWicket: b.is_wicket === 1,
        }))
      );
      firstInnings = {
        team: match.team_a,
        runs: fCalc.runs,
        wickets: fCalc.wickets,
        overs: fCalc.overs,
      };
      target = fCalc.runs + 1;
    }
  }

  const maxLegalBalls = match.overs_per_innings * 6;
  const inningsComplete = calc.legalBalls >= maxLegalBalls || calc.wickets >= 10;

  // Determine current over & which over is open for predictions
  const activeOverNumber = Math.min(
    match.overs_per_innings,
    Math.floor(calc.legalBalls / 6) + 1
  );
  const currentOverBallCount = (
    db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM balls WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ?"
      )
      .get(matchId, match.current_cycle, match.current_innings, activeOverNumber) as {
      cnt: number;
    }
  ).cnt;

  const currentOverStarted = currentOverBallCount > 0;
  let openOverForPrediction: number | null = null;
  if (!inningsComplete) {
    if (!currentOverStarted) {
      openOverForPrediction = activeOverNumber;
    } else if (activeOverNumber < match.overs_per_innings) {
      openOverForPrediction = activeOverNumber + 1;
    }
  }

  const lastSeqRow = db
    .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?")
    .get(matchId) as { max_seq: number };

  let matchSummary: string | null = null;
  if (target !== null && calc.runs >= target) {
    matchSummary = `${match.batting_team} won by ${10 - calc.wickets} wickets`;
  } else if (target !== null && inningsComplete) {
    if (calc.runs === target - 1) {
      matchSummary = "Match tied!";
    } else {
      matchSummary = `${match.bowling_team} won by ${target - 1 - calc.runs} runs`;
    }
  }

  return {
    matchId: match.id,
    cycle: match.current_cycle,
    innings: match.current_innings,
    battingTeam: match.batting_team,
    bowlingTeam: match.bowling_team,
    oversPerInnings: match.overs_per_innings,
    runs: calc.runs,
    wickets: calc.wickets,
    legalBalls: calc.legalBalls,
    overs: calc.overs,
    runRate: calc.runRate,
    extras: calc.extras,
    fours: calc.fours,
    sixes: calc.sixes,
    target,
    firstInnings,
    currentOverNumber: activeOverNumber,
    currentOverStarted,
    nextPredictableOver: openOverForPrediction,
    openOverForPrediction,
    topBatter: topBatterRow ?? null,
    topBowler: topBowlerRow ?? null,
    lastSeq: lastSeqRow.max_seq,
    inningsComplete,
    matchSummary,
  };
}
