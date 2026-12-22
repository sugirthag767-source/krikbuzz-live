import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import WebSocket from "ws";
import { openDatabase, seedAdmin, seedDemoMatch, type DbInstance } from "../src/db.js";
import { loadConfig } from "../src/config.js";
import { createApp, processSimulatedBallEffects } from "../src/app.js";
import { simulateNextBall } from "../src/simulator.js";
import { scorePredictionBucket } from "../src/predictions.js";
import { startServer, type RunningServer } from "../src/index.js";

describe("Phase 4: Predictions & leaderboard", () => {
  let db: DbInstance;
  let srv: RunningServer | null = null;
  const config = loadConfig({
    databasePath: ":memory:",
    jwtSecret: "pred-test-secret",
    adminEmail: "admin@pred.test",
    adminPassword: "AdminPassword!1",
    enableSimulator: false,
  });

  beforeEach(() => {
    db = openDatabase(":memory:");
    seedAdmin(db, config);
    seedDemoMatch(db);
  });

  afterEach(async () => {
    db.close();
    if (srv) {
      await srv.close();
      srv = null;
    }
  });

  it("scores 10 for exact bucket, 3 for adjacent bucket, 0 otherwise", () => {
    expect(scorePredictionBucket("0-5", 4)).toEqual({ actualBucket: "0-5", points: 10 });
    expect(scorePredictionBucket("6-10", 5)).toEqual({ actualBucket: "0-5", points: 3 });
    expect(scorePredictionBucket("0-5", 8)).toEqual({ actualBucket: "6-10", points: 3 });
    expect(scorePredictionBucket("6-10", 12)).toEqual({ actualBucket: "11+", points: 3 });
    expect(scorePredictionBucket("11+", 9)).toEqual({ actualBucket: "6-10", points: 3 });
    expect(scorePredictionBucket("0-5", 14)).toEqual({ actualBucket: "11+", points: 0 });
    expect(scorePredictionBucket("11+", 2)).toEqual({ actualBucket: "0-5", points: 0 });
  });

  it("prevents double prediction and locks once the over starts", async () => {
    const app = createApp({ db, config });
    const fan = await request(app).post("/api/auth/signup").send({
      email: "p1@test.com",
      password: "Password123",
      name: "Fan One",
    });
    const token = fan.body.token;

    // First prediction for over 1 succeeds
    const first = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(first.status).toBe(201);

    // Duplicate prediction for same over rejected
    const dup = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: "11+" });
    expect(dup.status).toBe(409);

    // DB unique constraint directly verified too
    expect(() => {
      db.prepare(
        "INSERT INTO predictions (match_id, user_id, cycle, innings, over_num, bucket) VALUES ('demo', ?, 1, 1, 1, '0-5')"
      ).run(fan.body.user.id);
    }).toThrow(/UNIQUE/i);

    // Start over 1 by bowling one ball -> over 1 is now locked for another user
    simulateNextBall(db, "demo", { isLegal: true, batRuns: 1, extraRuns: 0, extraType: null, isWicket: false });
    const fan2 = await request(app).post("/api/auth/signup").send({
      email: "p2@test.com",
      password: "Password123",
      name: "Fan Two",
    });
    const locked = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan2.body.token}`)
      .send({ innings: 1, over: 1, bucket: "0-5" });
    expect(locked.status).toBe(409);

    // Over 2 has not started yet, so fan2 can predict over 2
    const over2 = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan2.body.token}`)
      .send({ innings: 1, over: 2, bucket: "11+" });
    expect(over2.status).toBe(201);
  });

  it("scores over when ended, isolates cycles, and pushes leaderboard over WebSocket", async () => {
    srv = await startServer({ ...config, port: 0 });
    const base = `http://127.0.0.1:${srv.port}`;

    const a = await request(base).post("/api/auth/signup").send({
      email: "exact@test.com",
      password: "Password123",
      name: "Exact",
    });
    const b = await request(base).post("/api/auth/signup").send({
      email: "adj@test.com",
      password: "Password123",
      name: "Adjacent",
    });
    const c = await request(base).post("/api/auth/signup").send({
      email: "miss@test.com",
      password: "Password123",
      name: "Miss",
    });

    await request(base)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${a.body.token}`)
      .send({ innings: 1, over: 1, bucket: "0-5" });
    await request(base)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${b.body.token}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    await request(base)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${c.body.token}`)
      .send({ innings: 1, over: 1, bucket: "11+" });

    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=demo`);
    await new Promise<void>((resolve) => ws.once("open", () => resolve()));

    const lbUpdate = new Promise<any>((resolve) => {
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "leaderboard" && msg.lastScoredOver?.over === 1) {
          resolve(msg);
        }
      });
    });

    // Bowl 6 balls totaling 4 runs (bucket 0-5)
    const runs = [1, 1, 0, 2, 0, 0];
    for (const r of runs) {
      const step = simulateNextBall(srv.db, "demo", {
        isLegal: true,
        batRuns: r,
        extraRuns: 0,
        extraType: null,
        isWicket: false,
      });
      processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, step);
    }

    const pushed = await lbUpdate;
    ws.close();

    expect(pushed.lastScoredOver.runs).toBe(4);
    expect(pushed.lastScoredOver.bucket).toBe("0-5");
    expect(pushed.leaderboard[0]).toMatchObject({ name: "Exact", points: 10 });
    expect(pushed.leaderboard[1]).toMatchObject({ name: "Adjacent", points: 3 });
    expect(pushed.leaderboard[2]).toMatchObject({ name: "Miss", points: 0 });

    // Confirm GET /api/matches/demo/leaderboard matches
    const res = await request(base).get("/api/matches/demo/leaderboard");
    expect(res.status).toBe(200);
    expect(res.body.leaderboard[0].points).toBe(10);
  });
});
