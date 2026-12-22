import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { openDatabase, seedAdmin, seedDemoMatch, type DbInstance } from "../src/db.js";
import { loadConfig } from "../src/config.js";
import { createApp } from "../src/app.js";
import { UserRateLimiter } from "../src/moderation.js";

describe("Phase 5: Fan chat rate limit & moderation", () => {
  let db: DbInstance;
  const config = loadConfig({
    databasePath: ":memory:",
    jwtSecret: "chat-test-secret",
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

  it("rate limits user to 5 messages per 10 seconds and returns 429 on 6th", async () => {
    const app = createApp({ db, config, rateLimiter: new UserRateLimiter(5, 10_000) });
    const fan = await request(app).post("/api/auth/signup").send({
      email: "chatter@test.com",
      password: "Password123",
      name: "Chatter",
    });

    for (let i = 1; i <= 5; i++) {
      const ok = await request(app)
        .post("/api/matches/demo/chat")
        .set("Authorization", `Bearer ${fan.body.token}`)
        .send({ text: `Great shot ${i}!` });
      expect(ok.status).toBe(201);
    }

    const sixth = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fan.body.token}`)
      .send({ text: "Spam message 6!" });
    expect(sixth.status).toBe(429);
  });

  it("rejects abusive word-list messages with 422", async () => {
    const app = createApp({ db, config });
    const fan = await request(app).post("/api/auth/signup").send({
      email: "mod@test.com",
      password: "Password123",
      name: "Tester",
    });

    const res = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fan.body.token}`)
      .send({ text: "You are such an idiot" });
    expect(res.status).toBe(422);
  });

  it("uses LLM moderation when key is set, and fails open if LLM errors", async () => {
    const aiConfig = loadConfig({ ...config, geminiApiKey: "fake-key" });

    // Case 1: LLM blocks
    const blockFetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "BLOCK" }] } }],
        }),
        { status: 200 }
      )) as typeof fetch;

    const appBlock = createApp({ db, config: aiConfig, fetchFn: blockFetch });
    const fan = await request(appBlock).post("/api/auth/signup").send({
      email: "llmmod@test.com",
      password: "Password123",
      name: "LLM Fan",
    });

    const blocked = await request(appBlock)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fan.body.token}`)
      .send({ text: "Subtly hateful message here" });
    expect(blocked.status).toBe(422);

    // Case 2: LLM fails -> allow message (fail-open)
    const failFetch = (async () => {
      throw new Error("Network error");
    }) as typeof fetch;
    const appFailOpen = createApp({ db, config: aiConfig, fetchFn: failFetch });
    const allowed = await request(appFailOpen)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fan.body.token}`)
      .send({ text: "What a brilliant over!" });
    expect(allowed.status).toBe(201);
  });
});
