import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import WebSocket from "ws";
import { startServer, type RunningServer } from "../src/index.js";
import { loadConfig } from "../src/config.js";

describe("Phase 8: Exact API Contract Tests", () => {
  let srv: RunningServer | null = null;

  afterEach(async () => {
    if (srv) {
      await srv.close();
      srv = null;
    }
  });

  it("verifies every required REST & WebSocket endpoint in the contract", async () => {
    const config = loadConfig({
      port: 0,
      databasePath: ":memory:",
      jwtSecret: "contract-secret",
      adminEmail: "admin@contract.live",
      adminPassword: "ContractAdmin!1",
      enableSimulator: false,
      geminiApiKey: "",
    });
    srv = await startServer(config);
    const base = `http://127.0.0.1:${srv.port}`;

    // 1. GET /api/health
    const health = await request(base).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: "ok" });

    // 2. POST /api/auth/signup & login
    const signup = await request(base).post("/api/auth/signup").send({
      email: "contractfan@example.com",
      password: "Password123",
      name: "Contract Fan",
      role: "admin", // Must be ignored
    });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTruthy();
    expect(signup.body.user.role).toBe("fan");

    const login = await request(base).post("/api/auth/login").send({
      email: "admin@contract.live",
      password: "ContractAdmin!1",
    });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();
    expect(login.body.user.role).toBe("admin");

    const fanToken = signup.body.token;
    const adminToken = login.body.token;

    // 3. GET /api/matches
    const matches = await request(base).get("/api/matches");
    expect(matches.status).toBe(200);
    expect(matches.body.matches.some((m: { id: string }) => m.id === "demo")).toBe(true);

    // 4. POST /api/matches/:id/predictions
    const pred = await request(base)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(pred.status).toBe(201);

    // 5. WebSocket /ws?matchId=<id>&since=<seq>
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=demo&since=0`);
    await new Promise<void>((resolve) => ws.once("open", () => resolve()));
    const ballPromise = new Promise<any>((resolve) => {
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ball") resolve(msg);
      });
    });

    // 6. POST /api/matches/:id/simulate (admin only)
    const fanSim = await request(base)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({});
    expect(fanSim.status).toBe(403);

    const adminSim = await request(base)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false });
    expect(adminSim.status).toBe(201);

    const wsBall = await ballPromise;
    ws.close();
    expect(wsBall.type).toBe("ball");
    expect(Number.isInteger(wsBall.seq)).toBe(true);

    // 7. GET /api/matches/:id/balls?since=<seq>
    const balls = await request(base).get("/api/matches/demo/balls?since=0");
    expect(balls.status).toBe(200);
    expect(Array.isArray(balls.body.balls)).toBe(true);
    expect(balls.body.balls).toHaveLength(1);
    expect(balls.body.balls[0].seq).toBe(wsBall.seq);

    // 8. GET /api/matches/:id/leaderboard
    const lb = await request(base).get("/api/matches/demo/leaderboard");
    expect(lb.status).toBe(200);
    expect(Array.isArray(lb.body.leaderboard)).toBe(true);

    // 9. POST /api/matches/:id/chat
    const chat = await request(base)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "What a cover drive!" });
    expect(chat.status).toBe(201);

    // 10. POST /api/matches/:id/ask
    const ask = await request(base)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the current run rate?" });
    expect(ask.status).toBe(200);
    expect(typeof ask.body.answer).toBe("string");
  });

  it("recreates demo match and admin user automatically on a fresh DATABASE_PATH start", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "krikbuzz-fresh-"));
    const dbPath = path.join(tmpDir, "fresh.db");
    try {
      const config = loadConfig({
        port: 0,
        databasePath: dbPath,
        jwtSecret: "fresh-secret",
        adminEmail: "freshadmin@krikbuzz.live",
        adminPassword: "FreshPassword!1",
        enableSimulator: false,
      });
      srv = await startServer(config);
      const base = `http://127.0.0.1:${srv.port}`;

      const matches = await request(base).get("/api/matches");
      expect(matches.status).toBe(200);
      expect(matches.body.matches.some((m: { id: string }) => m.id === "demo" && m.status === "live")).toBe(true);

      const login = await request(base).post("/api/auth/login").send({
        email: "freshadmin@krikbuzz.live",
        password: "FreshPassword!1",
      });
      expect(login.status).toBe(200);
      expect(login.body.user.role).toBe("admin");
    } finally {
      if (srv) {
        await srv.close();
        srv = null;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
