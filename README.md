# Krikbuzz Live

A real-time cricket match centre built with **Node.js + TypeScript**, **Express**, plain **WebSockets (`ws`)**, **SQLite (`better-sqlite3`)**, **Google Gemini API** (with automatic template fallback), and a mobile-first **React + Vite** client styled with glassmorphism, neon gradients, **Framer Motion**, and **Lenis**.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Create `.env` from `.env.example`**
   ```bash
   cp .env.example .env
   ```
   Set a strong `JWT_SECRET`, your `ADMIN_EMAIL` / `ADMIN_PASSWORD`, and optionally `GEMINI_API_KEY` (leave blank to use the built-in template fallback).
3. **Run in development** (starts API + WS on `:3001` and React client on `:5173`)
   ```bash
   npm run dev
   ```
4. **Run all tests**
   ```bash
   npm test
   ```
5. **Production build & start**
   ```bash
   npm run build
   npm start
   ```

## Architecture

- **Backend (`server/src/`)**:
  - `db.ts`: SQLite with WAL mode and tables for `users`, `matches`, `balls`, `predictions`, `chat_messages`, `commentary_cache`, and `innings_summaries`. `balls.seq` uses `INTEGER PRIMARY KEY AUTOINCREMENT` so it never resets even after restart.
  - `auth.ts`: `bcrypt` password hashing, Bearer JWT tokens, `requireAuth` and `requireAdmin` middleware. Signup strictly creates `fan` users; the single admin is seeded from `.env`.
  - `scoreboard.ts`: Pure cricket maths (`calculateScoreboard`, `formatOvers`, `computeRunRate`). Wides and no-balls add runs but do **not** count as legal balls.
  - `simulator.ts`: Always-live `demo` match (default 2.5s per ball, ≤3s), looping across T5 innings with an incrementing `cycle` so over numbers never collide.
  - `ws.ts`: Plain `ws` server at `/ws?matchId=<id>&since=<seq>`. Uses a **buffer-then-catchup** protocol: live balls arriving during replay are buffered, missed balls are sent in order, then buffered balls flush with duplicate `seq` skipped.
  - `predictions.ts`: Locks when the first ball of an over is bowled. Enforces one pick per fan per `(match_id, cycle, innings, over_num)` via both server check and SQLite `UNIQUE` constraint.
  - `moderation.ts`: Sliding-window rate limit (5 messages / 10 seconds per user → HTTP `429`). Word-list check runs first, then Gemini moderation (HTTP `422` if abusive, **fail-open** if the LLM fails).
  - `ai.ts`: Non-blocking per-ball one-line commentary (cached + template fallback) sent as a separate WS message; `POST /api/matches/:id/ask` computes facts with SQL queries and never invents numbers; 3-highlight innings summaries.
- **Frontend (`client/src/`)**:
  - Dark glassmorphism UI with `Space Grotesk` + `Inter` (bundled via `@fontsource`), Framer Motion (with `MotionConfig reducedMotion="user"`), Lenis smooth scroll, word-by-word hero, 3D tilt live card, rolling counters, confetti + screen shake on 4/6, red flash on W, spring ball feed, animated tabs, pulsing `LIVE` dot, and iOS-style bottom navigation on mobile.

## Exact API Contract

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | `{ email, password, name }` → `{ token, user }` (always `fan`) |
| `POST` | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| `GET` | `/api/matches` | Lists matches with live scoreboard snapshots |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Returns `{ "balls": [...] }` after `seq` in order |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Streams `{ "type": "ball", "seq": ... }` plus commentary, leaderboard, chat |
| `POST` | `/api/matches/:id/predictions` | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/leaderboard` | Ranked fan prediction points |
| `POST` | `/api/matches/:id/chat` | `{ text }` (429 rate limit, 422 abusive) |
| `POST` | `/api/matches/:id/ask` | `{ question }` → `{ "answer": "..." }` |
| `POST` | `/api/matches/:id/simulate` | Admin only (`403` for fans) |

## Assumptions

- **Prediction scoring**: `10` points for an exact bucket match, `3` points for the adjacent bucket (`0-5` ↔ `6-10`, `6-10` ↔ `11+`), and `0` points otherwise (`0-5` vs `11+`).
- **Demo match format**: T5 (5 overs per innings, 2 innings per cycle) looping forever with an incrementing `cycle` counter so over numbers never clash.
- **Over locking**: Over `N` locks as soon as the first delivery (legal or extra) of that over is recorded in `balls`.
- **Extras rules**: Wides and no-balls add runs but do **not** increment legal balls; byes add runs and **do** increment legal balls.
- **LLM safety**: If `GEMINI_API_KEY` is missing, times out, or hits quota limits, commentary and Q&A fall back to deterministic SQL/template responses, and chat moderation fails open after passing the local word-list check.

## Deploy (Render — Long-Running WebSockets + Persistent SQLite Disk)

1. Push this repository to GitHub (make sure `.env` is **not** committed).
2. In [Render](https://render.com), click **New + → Blueprint** and select your repo. Render detects `render.yaml` automatically.
3. Fill in the secret environment variables when prompted:
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD`
   - `GEMINI_API_KEY` (optional)
4. Click **Apply**. Render builds the Docker image, attaches the persistent 1 GB disk at `/data` (storing `/data/krikbuzz.db`), checks `/api/health`, and serves both HTTP and WebSockets (`/ws`) on the same origin.
5. Note: A **Starter** plan (not Free) is required on Render for persistent disks so your SQLite database and global `seq` survive restarts and redeploys. (Alternative: Railway or Fly.io with a mounted volume at `/data` using the included `Dockerfile`.)
