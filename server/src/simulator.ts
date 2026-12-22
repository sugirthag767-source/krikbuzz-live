import { DEMO_MATCH_ID, type DbInstance } from "./db.js";
import {
  ballRecordToEvent,
  computeMatchScoreboard,
  type BallEvent,
  type BallRecord,
  type ExtraType,
} from "./scoreboard.js";

export interface SimulatedDelivery {
  isLegal: boolean;
  batRuns: number;
  extraRuns: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
}

const TEAM_A_BATTERS = [
  "R. Sharma",
  "Y. Jaiswal",
  "V. Kohli",
  "S. Yadav",
  "H. Pandya",
  "R. Pant",
  "R. Jadeja",
  "A. Patel",
  "J. Bumrah",
  "A. Singh",
  "K. Yadav",
];

const TEAM_B_BATTERS = [
  "T. Head",
  "D. Warner",
  "M. Marsh",
  "G. Maxwell",
  "M. Stoinis",
  "T. David",
  "M. Wade",
  "P. Cummins",
  "M. Starc",
  "A. Zampa",
  "J. Hazlewood",
];

const TEAM_A_BOWLERS = ["J. Bumrah", "A. Singh", "H. Pandya", "K. Yadav", "A. Patel"];
const TEAM_B_BOWLERS = ["M. Starc", "P. Cummins", "J. Hazlewood", "A. Zampa", "G. Maxwell"];

const WICKET_TYPES = ["caught", "bowled", "lbw", "caught behind", "run out"];

// Weighted realistic T20-style ball distribution (includes wides, no-balls, byes, 4s, 6s, wickets)
const OUTCOME_POOL: SimulatedDelivery[] = [
  { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 1, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 1, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 1, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 2, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 2, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 6, extraRuns: 0, extraType: null, isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: true, wicketType: "caught" },
  { isLegal: false, batRuns: 0, extraRuns: 1, extraType: "wide", isWicket: false, wicketType: null },
  { isLegal: false, batRuns: 1, extraRuns: 1, extraType: "noball", isWicket: false, wicketType: null },
  { isLegal: true, batRuns: 0, extraRuns: 1, extraType: "bye", isWicket: false, wicketType: null },
];

export interface SimulationStepResult {
  event: BallEvent;
  overEnded: {
    matchId: string;
    cycle: number;
    innings: number;
    overNum: number;
    overRuns: number;
  } | null;
  inningsEnded: {
    matchId: string;
    cycle: number;
    innings: number;
    nextInnings: number;
    nextCycle: number;
  } | null;
}

export interface SimulatorCallbacks {
  onBall?: (result: SimulationStepResult) => void;
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateRandomDelivery(): SimulatedDelivery {
  const base = pickRandom(OUTCOME_POOL);
  if (base.isWicket) {
    return { ...base, wicketType: pickRandom(WICKET_TYPES) };
  }
  return { ...base };
}

/**
 * Generates and persists the next ball for a match in SQLite.
 * Automatically transitions innings 1 -> 2 and loops cycle N -> N+1 forever for the live demo.
 */
export function simulateNextBall(
  db: DbInstance,
  matchId: string,
  forcedDelivery?: Partial<SimulatedDelivery>
): SimulationStepResult {
  const tx = db.transaction((): SimulationStepResult => {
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

    if (!match) {
      throw new Error(`Match '${matchId}' not found`);
    }

    const cycle = match.current_cycle;
    const innings = match.current_innings;

    const stats = db
      .prepare(
        `SELECT
           SUM(CASE WHEN is_legal = 1 THEN 1 ELSE 0 END) AS legal_balls,
           SUM(CASE WHEN is_wicket = 1 THEN 1 ELSE 0 END) AS wickets,
           SUM(total_runs) AS total_runs
         FROM balls
         WHERE match_id = ? AND cycle = ? AND innings = ?`
      )
      .get(matchId, cycle, innings) as {
      legal_balls: number | null;
      wickets: number | null;
      total_runs: number | null;
    };

    const legalBallsSoFar = stats.legal_balls ?? 0;
    const wicketsSoFar = stats.wickets ?? 0;
    const runsSoFar = stats.total_runs ?? 0;

    // Determine over_num (1-indexed) and ball_in_over
    const overNum = Math.floor(legalBallsSoFar / 6) + 1;
    const legalInCurrentOver = legalBallsSoFar % 6;

    const deliveryBase = generateRandomDelivery();
    const delivery: SimulatedDelivery = {
      isLegal: forcedDelivery?.isLegal ?? deliveryBase.isLegal,
      batRuns: forcedDelivery?.batRuns ?? deliveryBase.batRuns,
      extraRuns: forcedDelivery?.extraRuns ?? deliveryBase.extraRuns,
      extraType:
        forcedDelivery?.extraType !== undefined ? forcedDelivery.extraType : deliveryBase.extraType,
      isWicket: forcedDelivery?.isWicket ?? deliveryBase.isWicket,
      wicketType:
        forcedDelivery?.wicketType !== undefined
          ? forcedDelivery.wicketType
          : deliveryBase.wicketType,
    };

    // Enforce cricket rule: wides and no-balls are never legal deliveries
    if (delivery.extraType === "wide" || delivery.extraType === "noball") {
      delivery.isLegal = false;
      if (delivery.extraRuns <= 0) delivery.extraRuns = 1;
    }

    const ballInOver = delivery.isLegal ? legalInCurrentOver + 1 : legalInCurrentOver;
    const totalRuns = delivery.batRuns + delivery.extraRuns;

    const batters = innings === 1 ? TEAM_A_BATTERS : TEAM_B_BATTERS;
    const bowlers = innings === 1 ? TEAM_B_BOWLERS : TEAM_A_BOWLERS;

    const strikerIdx = Math.min(batters.length - 1, wicketsSoFar + ((legalBallsSoFar % 2 === 0) ? 0 : 1));
    const batter = batters[strikerIdx] ?? batters[0];
    const bowler = bowlers[(overNum - 1) % bowlers.length] ?? bowlers[0];

    const insertRes = db
      .prepare(
        `INSERT INTO balls (
          match_id, cycle, innings, over_num, ball_in_over, is_legal,
          bat_runs, extra_runs, total_runs, extra_type, is_wicket, wicket_type,
          batter, bowler
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        matchId,
        cycle,
        innings,
        overNum,
        ballInOver,
        delivery.isLegal ? 1 : 0,
        delivery.batRuns,
        delivery.extraRuns,
        totalRuns,
        delivery.extraType,
        delivery.isWicket ? 1 : 0,
        delivery.isWicket ? delivery.wicketType : null,
        batter,
        bowler
      );

    const newSeq = Number(insertRes.lastInsertRowid);
    const row = db.prepare("SELECT * FROM balls WHERE seq = ?").get(newSeq) as BallRecord;

    const newLegalBalls = legalBallsSoFar + (delivery.isLegal ? 1 : 0);
    const newWickets = wicketsSoFar + (delivery.isWicket ? 1 : 0);
    const newRuns = runsSoFar + totalRuns;

    let overEnded: SimulationStepResult["overEnded"] = null;
    if (delivery.isLegal && ballInOver === 6) {
      const overRunsRow = db
        .prepare(
          "SELECT COALESCE(SUM(total_runs), 0) AS runs FROM balls WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ?"
        )
        .get(matchId, cycle, innings, overNum) as { runs: number };
      overEnded = {
        matchId,
        cycle,
        innings,
        overNum,
        overRuns: overRunsRow.runs,
      };
    }

    // Check if innings ended
    const maxLegalBalls = match.overs_per_innings * 6;
    let chasedTarget = false;
    if (innings === 2) {
      const firstInningsRunsRow = db
        .prepare(
          "SELECT COALESCE(SUM(total_runs), 0) AS runs FROM balls WHERE match_id = ? AND cycle = ? AND innings = 1"
        )
        .get(matchId, cycle) as { runs: number };
      if (newRuns > firstInningsRunsRow.runs) {
        chasedTarget = true;
      }
    }

    let inningsEnded: SimulationStepResult["inningsEnded"] = null;
    const isInningsDone = newLegalBalls >= maxLegalBalls || newWickets >= 10 || chasedTarget;

    // Build scoreboard snapshot BEFORE advancing cycle so clients see the final ball's innings score
    const scoreboard = computeMatchScoreboard(db, matchId) ?? undefined;
    const event = ballRecordToEvent(row, scoreboard);

    if (isInningsDone) {
      // Score partial over if innings ended mid-over
      if (!overEnded) {
        const overRunsRow = db
          .prepare(
            "SELECT COALESCE(SUM(total_runs), 0) AS runs FROM balls WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ?"
          )
          .get(matchId, cycle, innings, overNum) as { runs: number };
        overEnded = {
          matchId,
          cycle,
          innings,
          overNum,
          overRuns: overRunsRow.runs,
        };
      }

      if (innings === 1) {
        db.prepare(
          "UPDATE matches SET current_innings = 2, batting_team = ?, bowling_team = ? WHERE id = ?"
        ).run(match.team_b, match.team_a, matchId);
        inningsEnded = { matchId, cycle, innings: 1, nextInnings: 2, nextCycle: cycle };
      } else {
        // Loop forever with incremented cycle so over numbers never clash
        const nextCycle = cycle + 1;
        db.prepare(
          "UPDATE matches SET current_cycle = ?, current_innings = 1, batting_team = ?, bowling_team = ? WHERE id = ?"
        ).run(nextCycle, match.team_a, match.team_b, matchId);
        inningsEnded = { matchId, cycle, innings: 2, nextInnings: 1, nextCycle };
      }
    }

    return { event, overEnded, inningsEnded };
  });

  return tx();
}

export class MatchSimulator {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly db: DbInstance,
    private readonly intervalMs: number,
    private readonly callbacks: SimulatorCallbacks = {},
    private readonly matchId: string = DEMO_MATCH_ID
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    const safeInterval = Math.min(Math.max(this.intervalMs, 100), 3000);
    this.timer = setInterval(() => {
      try {
        const result = simulateNextBall(this.db, this.matchId);
        this.callbacks.onBall?.(result);
      } catch (err) {
        console.error("[simulator] Failed to simulate ball:", err);
      }
    }, safeInterval);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
  }

  isRunning(): boolean {
    return this.running;
  }
}
