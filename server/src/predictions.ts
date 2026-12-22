import type { DbInstance } from "./db.js";

export type PredictionBucket = "0-5" | "6-10" | "11+";

export const BUCKET_ORDER: PredictionBucket[] = ["0-5", "6-10", "11+"];

export function isValidBucket(value: unknown): value is PredictionBucket {
  return value === "0-5" || value === "6-10" || value === "11+";
}

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

/**
 * Scoring rule:
 * - Exact bucket match: 10 points
 * - Adjacent bucket match (0-5 <-> 6-10, 6-10 <-> 11+): 3 points
 * - Otherwise (0-5 vs 11+): 0 points
 */
export function scorePredictionBucket(
  predicted: PredictionBucket,
  actualRuns: number
): { actualBucket: PredictionBucket; points: number } {
  const actualBucket = getBucketForRuns(actualRuns);
  const diff = Math.abs(BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actualBucket));
  const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
  return { actualBucket, points };
}

export interface PlacePredictionInput {
  matchId: string;
  userId: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  cycle?: number;
}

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

export interface PlacePredictionResult {
  ok: boolean;
  status: number;
  error?: string;
  prediction?: PredictionRecord;
}

export function placePrediction(
  db: DbInstance,
  input: PlacePredictionInput
): PlacePredictionResult {
  const match = db
    .prepare("SELECT id, current_cycle, current_innings, overs_per_innings FROM matches WHERE id = ?")
    .get(input.matchId) as
    | { id: string; current_cycle: number; current_innings: number; overs_per_innings: number }
    | undefined;

  if (!match) {
    return { ok: false, status: 404, error: "Match not found" };
  }

  if (!isValidBucket(input.bucket)) {
    return { ok: false, status: 400, error: "Bucket must be one of: 0-5, 6-10, 11+" };
  }

  if (!Number.isInteger(input.innings) || input.innings < 1 || input.innings > 2) {
    return { ok: false, status: 400, error: "Innings must be 1 or 2" };
  }

  if (
    !Number.isInteger(input.over) ||
    input.over < 1 ||
    input.over > match.overs_per_innings
  ) {
    return {
      ok: false,
      status: 400,
      error: `Over must be an integer between 1 and ${match.overs_per_innings}`,
    };
  }

  const cycle = input.cycle ?? match.current_cycle;

  // Reject predictions for past innings within the current cycle
  if (cycle === match.current_cycle && input.innings < match.current_innings) {
    return { ok: false, status: 409, error: "This innings has already finished" };
  }

  // Lock rule: once ANY ball of that over exists in the DB, predictions for it are locked
  const existingBall = db
    .prepare(
      "SELECT 1 FROM balls WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ? LIMIT 1"
    )
    .get(input.matchId, cycle, input.innings, input.over);

  if (existingBall) {
    return {
      ok: false,
      status: 409,
      error: `Predictions for innings ${input.innings} over ${input.over} are locked`,
    };
  }

  // Explicit server check for duplicate prediction before insert
  const dup = db
    .prepare(
      "SELECT id FROM predictions WHERE match_id = ? AND user_id = ? AND cycle = ? AND innings = ? AND over_num = ?"
    )
    .get(input.matchId, input.userId, cycle, input.innings, input.over);

  if (dup) {
    return {
      ok: false,
      status: 409,
      error: "You already predicted this over",
    };
  }

  try {
    const res = db
      .prepare(
        `INSERT INTO predictions (match_id, user_id, cycle, innings, over_num, bucket)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(input.matchId, input.userId, cycle, input.innings, input.over, input.bucket);

    const row = db
      .prepare("SELECT * FROM predictions WHERE id = ?")
      .get(Number(res.lastInsertRowid)) as {
      id: number;
      match_id: string;
      user_id: number;
      cycle: number;
      innings: number;
      over_num: number;
      bucket: PredictionBucket;
      points: number | null;
      status: "pending" | "scored";
      created_at: string;
      scored_at: string | null;
    };

    return {
      ok: true,
      status: 201,
      prediction: {
        id: row.id,
        matchId: row.match_id,
        userId: row.user_id,
        cycle: row.cycle,
        innings: row.innings,
        over: row.over_num,
        bucket: row.bucket,
        points: row.points,
        status: row.status,
        createdAt: row.created_at,
        scoredAt: row.scored_at,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("UNIQUE constraint")) {
      return { ok: false, status: 409, error: "You already predicted this over" };
    }
    throw err;
  }
}

export interface ScoredPredictionSummary {
  overRuns: number;
  actualBucket: PredictionBucket;
  scoredCount: number;
}

export function scoreOverPredictions(
  db: DbInstance,
  matchId: string,
  cycle: number,
  innings: number,
  overNum: number,
  overRuns: number
): ScoredPredictionSummary {
  const pending = db
    .prepare(
      `SELECT id, bucket FROM predictions
       WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ? AND status = 'pending'`
    )
    .all(matchId, cycle, innings, overNum) as { id: number; bucket: PredictionBucket }[];

  const actualBucket = getBucketForRuns(overRuns);
  if (pending.length === 0) {
    return { overRuns, actualBucket, scoredCount: 0 };
  }

  const updateStmt = db.prepare(
    "UPDATE predictions SET points = ?, status = 'scored', scored_at = datetime('now') WHERE id = ?"
  );

  const tx = db.transaction(() => {
    for (const p of pending) {
      const { points } = scorePredictionBucket(p.bucket, overRuns);
      updateStmt.run(points, p.id);
    }
  });
  tx();

  return { overRuns, actualBucket, scoredCount: pending.length };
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

export function getLeaderboard(db: DbInstance, matchId: string): LeaderboardEntry[] {
  const rows = db
    .prepare(
      `SELECT
         p.user_id AS userId,
         u.name AS name,
         COALESCE(SUM(CASE WHEN p.status = 'scored' THEN p.points ELSE 0 END), 0) AS points,
         COUNT(p.id) AS predictions,
         SUM(CASE WHEN p.points = 10 THEN 1 ELSE 0 END) AS exactHits,
         SUM(CASE WHEN p.points = 3 THEN 1 ELSE 0 END) AS adjacentHits
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = ?
       GROUP BY p.user_id, u.name
       ORDER BY points DESC, exactHits DESC, predictions DESC, u.name ASC
       LIMIT 50`
    )
    .all(matchId) as Array<{
    userId: number;
    name: string;
    points: number;
    predictions: number;
    exactHits: number;
    adjacentHits: number;
  }>;

  return rows.map((row, idx) => ({
    rank: idx + 1,
    ...row,
  }));
}

export function getUserPredictions(
  db: DbInstance,
  matchId: string,
  userId: number
): PredictionRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM predictions
       WHERE match_id = ? AND user_id = ?
       ORDER BY cycle DESC, innings DESC, over_num DESC
       LIMIT 20`
    )
    .all(matchId, userId) as Array<{
    id: number;
    match_id: string;
    user_id: number;
    cycle: number;
    innings: number;
    over_num: number;
    bucket: PredictionBucket;
    points: number | null;
    status: "pending" | "scored";
    created_at: string;
    scored_at: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    matchId: row.match_id,
    userId: row.user_id,
    cycle: row.cycle,
    innings: row.innings,
    over: row.over_num,
    bucket: row.bucket,
    points: row.points,
    status: row.status,
    createdAt: row.created_at,
    scoredAt: row.scored_at,
  }));
}
