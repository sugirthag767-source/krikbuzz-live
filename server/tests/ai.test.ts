import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { openDatabase, seedAdmin, seedDemoMatch, type DbInstance } from "../src/db.js";
import { loadConfig } from "../src/config.js";
import { createApp } from "../src/app.js";
import { simulateNextBall } from "../src/simulator.js";
import { generateBallCommentary, generateInningsSummary } from "../src/ai.js";

describe("Phase 6: AI commentary, Ask the match & innings summary", () => {
  let db: DbInstance;
  const config = loadConfig({
    databasePath: ":memory:",
    jwtSecret: "ai-test-secret",
    geminiApiKey: "",
    enableSimulator: false,
  });

  beforeEach(() => {
    db = openDatabase(":memory:");
    seedAdmin(db, config);
    seedDemoMatch(db);
  });

  afterEach(() => {
    db.close();
  });

  it("generates template commentary fallback and caches results", async () => {
    const step = simulateNextBall(db, "demo", {
      isLegal: true,
      batRuns: 6,
      extraRuns: 0,
      extraType: null,
      isWicket: false,
    });

    const first = await generateBallCommentary(db, step.event, config);
    expect(first.source).toBe("template");
    expect(first.commentary).toContain("SIX");

    const second = await generateBallCommentary(db, step.event, config);
    expect(second.source).toBe("cache");
    expect(second.commentary).toBe(first.commentary);
  });

  it("falls back to template commentary when Gemini API fails", async () => {
    const aiConfig = loadConfig({ ...config, geminiApiKey: "bad-key" });
    const failingFetch = (async () => new Response("Quota exceeded", { status: 429 })) as typeof fetch;

    const step = simulateNextBall(db, "demo", {
      isLegal: true,
      batRuns: 0,
      extraRuns: 0,
      extraType: null,
      isWicket: true,
      wicketType: "bowled",
    });

    const result = await generateBallCommentary(db, step.event, aiConfig, failingFetch);
    expect(result.source).toBe("template");
    expect(result.commentary).toContain("OUT!");
  });

  it("Ask the match grounds answers strictly in SQL facts and refuses unanswerable questions", async () => {
    const app = createApp({ db, config });

    simulateNextBall(db, "demo", { isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false });
    simulateNextBall(db, "demo", { isLegal: true, batRuns: 6, extraRuns: 0, extraType: null, isWicket: false });
    simulateNextBall(db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: true, wicketType: "caught" });

    const scoreRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the score and run rate?" });
    expect(scoreRes.status).toBe(200);
    expect(scoreRes.body.answer).toContain("10/1");
    expect(scoreRes.body.answer).toContain("0.3");

    const wicketsRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "How many wickets have fallen?" });
    expect(wicketsRes.status).toBe(200);
    expect(wicketsRes.body.answer).toContain("1 wicket");

    const topRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "Who is the top scorer?" });
    expect(topRes.status).toBe(200);
    expect(topRes.body.answer).toMatch(/\d+ runs/);

    const refuseRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the weather forecast at the stadium tomorrow?" });
    expect(refuseRes.status).toBe(200);
    expect(refuseRes.body.answer.toLowerCase()).toContain("cannot answer");
  });

  it("generates and caches 3 highlights for an innings summary", async () => {
    simulateNextBall(db, "demo", { isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false });
    simulateNextBall(db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: true });

    const highlights = await generateInningsSummary(db, "demo", 1, 1, config);
    expect(highlights).toHaveLength(3);
    expect(highlights[0]).toContain("4/1");
  });

  it("rejects hallucinated numbers from LLM in Ask the match and falls back to exact SQL facts", async () => {
    const aiConfig = loadConfig({ ...config, geminiApiKey: "fake-key" });
    simulateNextBall(db, "demo", { isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false });
    simulateNextBall(db, "demo", { isLegal: true, batRuns: 6, extraRuns: 0, extraType: null, isWicket: false });

    const hallucinatingFetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "India have scored 999 runs so far." }] } }],
        }),
        { status: 200 }
      )) as typeof fetch;

    const app = createApp({ db, config: aiConfig, fetchFn: hallucinatingFetch });
    const res = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the score?" });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe("template");
    expect(res.body.answer).toContain("10/0");
    expect(res.body.answer).not.toContain("999");
  });
});
