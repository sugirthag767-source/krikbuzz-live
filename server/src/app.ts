import fs from "node:fs";
import path from "node:path";
import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { DbInstance } from "./db.js";
import { createAuthRouter, requireAdmin, requireAuth } from "./auth.js";
import { ballRecordToEvent, computeMatchScoreboard, type BallRecord } from "./scoreboard.js";
import { simulateNextBall, type SimulationStepResult } from "./simulator.js";
import {
  getLeaderboard,
  getUserPredictions,
  placePrediction,
  scoreOverPredictions,
} from "./predictions.js";
import { moderateMessage, UserRateLimiter } from "./moderation.js";
import { answerMatchQuestion, generateBallCommentary, generateInningsSummary } from "./ai.js";
import type { MatchWebSocketHub } from "./ws.js";

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(["0-5", "6-10", "11+"]),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, "Message cannot be empty").max(400, "Message is too long"),
});

const askSchema = z.object({
  question: z.string().trim().min(1, "Question cannot be empty").max(300, "Question is too long"),
});

export interface AppDependencies {
  db: DbInstance;
  config: AppConfig;
  getHub?: () => MatchWebSocketHub | null;
  onBallSimulated?: (result: SimulationStepResult) => void;
  rateLimiter?: UserRateLimiter;
  fetchFn?: typeof fetch;
}

export function processSimulatedBallEffects(
  deps: AppDependencies,
  result: SimulationStepResult
): void {
  const { db, config } = deps;
  const hub = deps.getHub?.() ?? null;
  const matchId = result.event.matchId;

  // 1. Send ball IMMEDIATELY (pre-serialized once, single loop, zero DB work inside broadcast).
  if (hub) {
    hub.broadcastBall(matchId, result.event);
  }

  // 2. Defer scoring, commentary cache/generation, and innings summaries to the next tick
  // so TCP writes for all live WebSocket clients flush immediately without being blocked.
  const runAfterBroadcast = () => {
    if (result.overEnded) {
      const scored = scoreOverPredictions(
        db,
        matchId,
        result.overEnded.cycle,
        result.overEnded.innings,
        result.overEnded.overNum,
        result.overEnded.overRuns
      );
      if (hub) {
        hub.broadcastEvent(matchId, {
          type: "leaderboard",
          matchId,
          leaderboard: getLeaderboard(db, matchId),
          lastScoredOver: {
            cycle: result.overEnded.cycle,
            innings: result.overEnded.innings,
            over: result.overEnded.overNum,
            runs: scored.overRuns,
            bucket: scored.actualBucket,
            scoredCount: scored.scoredCount,
          },
        });
      }
    }

    // Fire-and-forget per-ball AI commentary sent as a separate WS message
    void generateBallCommentary(db, result.event, config, deps.fetchFn)
      .then(({ commentary, source }) => {
        if (hub) {
          hub.broadcastEvent(matchId, {
            type: "commentary",
            matchId,
            seq: result.event.seq,
            commentary,
            source,
          });
        }
      })
      .catch(() => {
        // Never crash the server on commentary generation failure
      });

    // Optional innings summary with 3 highlights when an innings ends
    if (result.inningsEnded) {
      const ended = result.inningsEnded;
      void generateInningsSummary(db, matchId, ended.cycle, ended.innings, config, deps.fetchFn)
        .then((highlights) => {
          if (hub) {
            hub.broadcastEvent(matchId, {
              type: "innings_summary",
              matchId,
              cycle: ended.cycle,
              innings: ended.innings,
              highlights,
              nextInnings: ended.nextInnings,
              nextCycle: ended.nextCycle,
            });
          }
        })
        .catch(() => {
          // Ignore optional summary failures
        });
    }
  };

  // In HTTP/test paths without a WS hub, score immediately so assertions see updated DB state synchronously.
  if (hub) {
    setImmediate(runAfterBroadcast);
  } else {
    runAfterBroadcast();
  }
}

export function createApp(deps: AppDependencies): express.Express {
  const { db, config } = deps;
  const app = express();
  const chatRateLimiter = deps.rateLimiter ?? new UserRateLimiter(5, 10_000);

  app.use(
    cors({
      origin: config.clientOrigin ? [config.clientOrigin, "http://localhost:5173"] : true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  // Exact contract: GET /api/health
  app.get("/api/health", (_req: Request, res: Response) => {
    res.status(200).json({ status: "ok" });
  });

  // Auth routes: /api/auth/signup, /api/auth/login, /api/auth/me
  app.use("/api/auth", createAuthRouter(db, config));

  // GET /api/matches
  app.get("/api/matches", (_req: Request, res: Response) => {
    const rows = db
      .prepare("SELECT * FROM matches ORDER BY CASE WHEN status = 'live' THEN 0 ELSE 1 END, id ASC")
      .all() as Array<{
      id: string;
      title: string;
      team_a: string;
      team_b: string;
      short_a: string;
      short_b: string;
      overs_per_innings: number;
      status: string;
      current_cycle: number;
      current_innings: number;
      batting_team: string;
      bowling_team: string;
      created_at: string;
    }>;

    const matches = rows.map((row) => ({
      id: row.id,
      title: row.title,
      teamA: row.team_a,
      teamB: row.team_b,
      shortA: row.short_a,
      shortB: row.short_b,
      oversPerInnings: row.overs_per_innings,
      status: row.status,
      cycle: row.current_cycle,
      innings: row.current_innings,
      battingTeam: row.batting_team,
      bowlingTeam: row.bowling_team,
      scoreboard: computeMatchScoreboard(db, row.id),
    }));

    res.status(200).json({ matches });
  });

  // GET /api/matches/:id
  app.get("/api/matches/:id", (req: Request, res: Response) => {
    const matchId = req.params.id;
    const scoreboard = computeMatchScoreboard(db, matchId);
    if (!scoreboard) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    const match = db
      .prepare("SELECT * FROM matches WHERE id = ?")
      .get(matchId) as Record<string, unknown>;

    const latestSummary = db
      .prepare(
        "SELECT cycle, innings, highlights_json, created_at FROM innings_summaries WHERE match_id = ? ORDER BY id DESC LIMIT 1"
      )
      .get(matchId) as
      | { cycle: number; innings: number; highlights_json: string; created_at: string }
      | undefined;

    res.status(200).json({
      match: {
        id: match.id,
        title: match.title,
        teamA: match.team_a,
        teamB: match.team_b,
        shortA: match.short_a,
        shortB: match.short_b,
        oversPerInnings: match.overs_per_innings,
        status: match.status,
      },
      scoreboard,
      latestSummary: latestSummary
        ? {
            cycle: latestSummary.cycle,
            innings: latestSummary.innings,
            highlights: JSON.parse(latestSummary.highlights_json) as string[],
            createdAt: latestSummary.created_at,
          }
        : null,
    });
  });

  // Exact contract: GET /api/matches/:id/balls?since=<seq>
  app.get("/api/matches/:id/balls", (req: Request, res: Response) => {
    const matchId = req.params.id;
    const matchExists = db.prepare("SELECT 1 FROM matches WHERE id = ?").get(matchId);
    if (!matchExists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    const rawSince = req.query.since;
    const since =
      typeof rawSince === "string" && rawSince.trim() !== ""
        ? Math.max(0, Number.parseInt(rawSince, 10) || 0)
        : 0;

    const rows = db
      .prepare("SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC")
      .all(matchId, since) as BallRecord[];

    const balls = rows.map((row) => ballRecordToEvent(row));
    res.status(200).json({ balls });
  });

  // Exact contract: POST /api/matches/:id/predictions with {innings, over, bucket}
  app.post(
    "/api/matches/:id/predictions",
    requireAuth(config, db),
    (req: Request, res: Response) => {
      const parsed = predictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? "Invalid prediction payload",
        });
        return;
      }

      const result = placePrediction(db, {
        matchId: req.params.id,
        userId: req.user!.id,
        innings: parsed.data.innings,
        over: parsed.data.over,
        bucket: parsed.data.bucket,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      // Broadcast leaderboard update so newly joined predictors appear live
      const hub = deps.getHub?.();
      if (hub) {
        hub.broadcastEvent(req.params.id, {
          type: "leaderboard",
          matchId: req.params.id,
          leaderboard: getLeaderboard(db, req.params.id),
        });
      }

      res.status(201).json({ prediction: result.prediction });
    }
  );

  // User's own recent predictions (for UI display)
  app.get(
    "/api/matches/:id/predictions/me",
    requireAuth(config, db),
    (req: Request, res: Response) => {
      const predictions = getUserPredictions(db, req.params.id, req.user!.id);
      res.status(200).json({ predictions });
    }
  );

  // Exact contract: GET /api/matches/:id/leaderboard
  app.get("/api/matches/:id/leaderboard", (req: Request, res: Response) => {
    const matchId = req.params.id;
    const matchExists = db.prepare("SELECT 1 FROM matches WHERE id = ?").get(matchId);
    if (!matchExists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    const leaderboard = getLeaderboard(db, matchId);
    res.status(200).json({ matchId, leaderboard });
  });

  // Recent chat history for UI
  app.get("/api/matches/:id/chat", (req: Request, res: Response) => {
    const matchId = req.params.id;
    const matchExists = db.prepare("SELECT 1 FROM matches WHERE id = ?").get(matchId);
    if (!matchExists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    const rows = db
      .prepare(
        `SELECT id, match_id AS matchId, user_id AS userId, user_name AS userName, text, created_at AS createdAt
         FROM chat_messages
         WHERE match_id = ?
         ORDER BY id DESC
         LIMIT 50`
      )
      .all(matchId) as Array<{
      id: number;
      matchId: string;
      userId: number;
      userName: string;
      text: string;
      createdAt: string;
    }>;

    res.status(200).json({ messages: rows.reverse() });
  });

  // Exact contract: POST /api/matches/:id/chat with {text}
  app.post(
    "/api/matches/:id/chat",
    requireAuth(config, db),
    async (req: Request, res: Response) => {
      const matchId = req.params.id;
      const matchExists = db.prepare("SELECT 1 FROM matches WHERE id = ?").get(matchId);
      if (!matchExists) {
        res.status(404).json({ error: "Match not found" });
        return;
      }

      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid message" });
        return;
      }

      // Rate limit: 5 messages per 10 seconds per user -> 429
      const rate = chatRateLimiter.check(`${req.user!.id}`);
      if (!rate.allowed) {
        res.setHeader("Retry-After", String(Math.ceil(rate.retryAfterMs / 1000)));
        res.status(429).json({
          error: "Too many messages. Limit is 5 messages per 10 seconds.",
        });
        return;
      }

      // Moderation: word-list + Gemini (fail-open if LLM fails) -> 422
      const mod = await moderateMessage(parsed.data.text, config, deps.fetchFn);
      if (!mod.allowed) {
        res.status(422).json({ error: mod.reason ?? "Message rejected by moderation" });
        return;
      }

      const insert = db
        .prepare(
          "INSERT INTO chat_messages (match_id, user_id, user_name, text) VALUES (?, ?, ?, ?)"
        )
        .run(matchId, req.user!.id, req.user!.name, parsed.data.text);

      const message = db
        .prepare(
          `SELECT id, match_id AS matchId, user_id AS userId, user_name AS userName, text, created_at AS createdAt
           FROM chat_messages WHERE id = ?`
        )
        .get(Number(insert.lastInsertRowid)) as {
        id: number;
        matchId: string;
        userId: number;
        userName: string;
        text: string;
        createdAt: string;
      };

      const hub = deps.getHub?.();
      if (hub) {
        hub.broadcastEvent(matchId, { type: "chat", message });
      }

      res.status(201).json({ message });
    }
  );

  // Exact contract: POST /api/matches/:id/ask with {question} -> { answer }
  app.post("/api/matches/:id/ask", async (req: Request, res: Response) => {
    const matchId = req.params.id;
    const matchExists = db.prepare("SELECT 1 FROM matches WHERE id = ?").get(matchId);
    if (!matchExists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Question is required" });
      return;
    }

    const result = await answerMatchQuestion(db, matchId, parsed.data.question, config, deps.fetchFn);
    res.status(200).json({ answer: result.answer, source: result.source });
  });

  // Exact contract: POST /api/matches/:id/simulate (admin only, 403 for fans)
  app.post(
    "/api/matches/:id/simulate",
    requireAuth(config, db),
    requireAdmin,
    (req: Request, res: Response) => {
      const matchId = req.params.id;
      const matchExists = db.prepare("SELECT 1 FROM matches WHERE id = ?").get(matchId);
      if (!matchExists) {
        res.status(404).json({ error: "Match not found" });
        return;
      }

      const body = req.body as Partial<{
        isLegal: boolean;
        batRuns: number;
        extraRuns: number;
        extraType: "wide" | "noball" | "bye" | null;
        isWicket: boolean;
        wicketType: string | null;
      }>;

      const forced =
        body && typeof body === "object" && Object.keys(body).length > 0
          ? {
              isLegal: typeof body.isLegal === "boolean" ? body.isLegal : undefined,
              batRuns: typeof body.batRuns === "number" ? body.batRuns : undefined,
              extraRuns: typeof body.extraRuns === "number" ? body.extraRuns : undefined,
              extraType:
                body.extraType === "wide" ||
                body.extraType === "noball" ||
                body.extraType === "bye" ||
                body.extraType === null
                  ? body.extraType
                  : undefined,
              isWicket: typeof body.isWicket === "boolean" ? body.isWicket : undefined,
              wicketType: typeof body.wicketType === "string" ? body.wicketType : undefined,
            }
          : undefined;

      const result = simulateNextBall(db, matchId, forced);
      if (deps.onBallSimulated) {
        deps.onBallSimulated(result);
      } else {
        processSimulatedBallEffects(deps, result);
      }

      res.status(201).json({
        ball: result.event,
        overEnded: result.overEnded,
        inningsEnded: result.inningsEnded,
      });
    }
  );

  // Serve built React frontend in production
  const clientDist = path.resolve(process.cwd(), "dist/client");
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get("*", (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/ws")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  // Error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[server] Unhandled error:", err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
