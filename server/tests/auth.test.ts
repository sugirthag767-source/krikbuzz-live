import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { openDatabase, seedAdmin, seedDemoMatch, type DbInstance } from "../src/db.js";
import { loadConfig } from "../src/config.js";
import { createApp } from "../src/app.js";

describe("Phase 1: Backend & Auth", () => {
  let db: DbInstance;
  const config = loadConfig({
    databasePath: ":memory:",
    jwtSecret: "test-secret-key",
    adminEmail: "boss@krikbuzz.live",
    adminPassword: "StrongPassword!1",
    adminName: "Super Admin",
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

  it("GET /api/health returns { status: 'ok' }", async () => {
    const app = createApp({ db, config });
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("signup creates a hashed fan account even if role:'admin' is supplied", async () => {
    const app = createApp({ db, config });
    const res = await request(app).post("/api/auth/signup").send({
      email: "fan@example.com",
      password: "Password123",
      name: "Cricket Fan",
      role: "admin",
    });

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user).toMatchObject({
      email: "fan@example.com",
      name: "Cricket Fan",
      role: "fan",
    });

    const row = db
      .prepare("SELECT password_hash, role FROM users WHERE email = ?")
      .get("fan@example.com") as { password_hash: string; role: string };
    expect(row.role).toBe("fan");
    expect(row.password_hash).not.toBe("Password123");
    expect(row.password_hash.startsWith("$2")).toBe(true);
  });

  it("rejects duplicate email signup and wrong password login", async () => {
    const app = createApp({ db, config });
    await request(app).post("/api/auth/signup").send({
      email: "dup@example.com",
      password: "Password123",
      name: "First User",
    });

    const dup = await request(app).post("/api/auth/signup").send({
      email: "DUP@example.com",
      password: "Password456",
      name: "Second User",
    });
    expect(dup.status).toBe(409);

    const badLogin = await request(app).post("/api/auth/login").send({
      email: "dup@example.com",
      password: "WrongPassword",
    });
    expect(badLogin.status).toBe(401);
  });

  it("seeded admin can log in and call simulate, while fan gets 403 and anon gets 401", async () => {
    const app = createApp({ db, config });

    const anon = await request(app).post("/api/matches/demo/simulate").send({});
    expect(anon.status).toBe(401);

    const fanRes = await request(app).post("/api/auth/signup").send({
      email: "viewer@example.com",
      password: "Password123",
      name: "Viewer",
    });
    const fanSim = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${fanRes.body.token}`)
      .send({});
    expect(fanSim.status).toBe(403);

    const adminLogin = await request(app).post("/api/auth/login").send({
      email: config.adminEmail,
      password: config.adminPassword,
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe("admin");

    const adminSim = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminLogin.body.token}`)
      .send({});
    expect(adminSim.status).toBe(201);
    expect(adminSim.body.ball.type).toBe("ball");
  });
});
