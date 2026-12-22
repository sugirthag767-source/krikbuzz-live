import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import type { AppConfig } from "./config.js";

export type DbInstance = Database.Database;

export const DEMO_MATCH_ID = "demo";
export const DEMO_OVERS_PER_INNINGS = 5;

export function openDatabase(databasePath: string): DbInstance {
  if (databasePath !== ":memory:") {
    const dir = path.dirname(path.resolve(databasePath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  initSchema(db);
  return db;
}

export function initSchema(db: DbInstance): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('fan', 'admin')) DEFAULT 'fan',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      team_a TEXT NOT NULL,
      team_b TEXT NOT NULL,
      short_a TEXT NOT NULL DEFAULT 'IND',
      short_b TEXT NOT NULL DEFAULT 'AUS',
      overs_per_innings INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL CHECK (status IN ('upcoming', 'live', 'completed')) DEFAULT 'live',
      current_cycle INTEGER NOT NULL DEFAULT 1,
      current_innings INTEGER NOT NULL DEFAULT 1,
      batting_team TEXT NOT NULL,
      bowling_team TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS balls (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL DEFAULT 1,
      over_num INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      is_legal INTEGER NOT NULL CHECK (is_legal IN (0, 1)),
      bat_runs INTEGER NOT NULL DEFAULT 0,
      extra_runs INTEGER NOT NULL DEFAULT 0,
      total_runs INTEGER NOT NULL DEFAULT 0,
      extra_type TEXT CHECK (extra_type IN ('wide', 'noball', 'bye') OR extra_type IS NULL),
      is_wicket INTEGER NOT NULL CHECK (is_wicket IN (0, 1)) DEFAULT 0,
      wicket_type TEXT,
      batter TEXT NOT NULL,
      bowler TEXT NOT NULL,
      commentary TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls(match_id, seq);
    CREATE INDEX IF NOT EXISTS idx_balls_match_cycle_innings_over ON balls(match_id, cycle, innings, over_num);

    CREATE TABLE IF NOT EXISTS predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      cycle INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over_num INTEGER NOT NULL,
      bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
      points INTEGER,
      status TEXT NOT NULL CHECK (status IN ('pending', 'scored')) DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      scored_at TEXT,
      UNIQUE (match_id, user_id, cycle, innings, over_num),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_predictions_match_lookup ON predictions(match_id, cycle, innings, over_num);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_match_id ON chat_messages(match_id, id);

    CREATE TABLE IF NOT EXISTS commentary_cache (
      cache_key TEXT PRIMARY KEY,
      commentary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS innings_summaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      highlights_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (match_id, cycle, innings),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );
  `);
}

export function seedAdmin(db: DbInstance, config: AppConfig): void {
  const email = config.adminEmail.trim().toLowerCase();
  const existing = db
    .prepare("SELECT id, role FROM users WHERE email = ?")
    .get(email) as { id: number; role: string } | undefined;

  if (!existing) {
    const hash = bcrypt.hashSync(config.adminPassword, 10);
    db.prepare(
      "INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, 'admin')"
    ).run(email, hash, config.adminName);
  } else if (existing.role !== "admin") {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existing.id);
  }
}

export function seedDemoMatch(db: DbInstance): void {
  db.prepare(`
    INSERT INTO matches (id, title, team_a, team_b, short_a, short_b, overs_per_innings, status, current_cycle, current_innings, batting_team, bowling_team)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'live', 1, 1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET status = 'live'
  `).run(
    DEMO_MATCH_ID,
    "India vs Australia — Live T5 Clash",
    "India",
    "Australia",
    "IND",
    "AUS",
    DEMO_OVERS_PER_INNINGS,
    "India",
    "Australia"
  );
}
