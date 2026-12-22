# Krikbuzz Live — Build Plan

Real-time cricket match centre built with Node.js, TypeScript, Express, `ws`, SQLite (`better-sqlite3`), Google Gemini API (with template fallback), React + Vite, Framer Motion, and Lenis.

## Checklist

- [x] **Phase 1: Backend and auth** — Project setup, TypeScript config, SQLite schema (`users`, `matches`, `balls`, `predictions`, `chat_messages`), bcrypt + Bearer JWT auth (`/api/auth/signup`, `/api/auth/login`), role middleware (`fan` / `admin`), seeded admin from `.env`, `/api/health`, auth & role tests.
- [x] **Phase 2: Ball simulator and scoreboard** — Always-live `demo` match (<=3s per ball, looping forever), persistent monotonic global `seq`, runs/wickets/wides/no-balls/byes, exact scoreboard math (runs, wickets, overs like `4.3`, run rate), admin-only `POST /api/matches/:id/simulate`, `GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>`, scoreboard math unit tests.
- [x] **Phase 3: Realtime WebSocket hub** — Plain `ws` server at `/ws?matchId=<id>&since=<seq>`, <1s broadcast of `{ type: "ball", seq, ... }`, buffer-then-catchup replay deduplicating `seq`, 50-client fanout test and reconnect test.
- [x] **Phase 4: Predictions and leaderboard** — Over prediction endpoint `POST /api/matches/:id/predictions` (`0-5`, `6-10`, `11+`), lock when over starts, unique constraint per fan per `(match_id, cycle, innings, over)`, cycle tracking for looping demo, scoring (10 exact / 3 adjacent bucket), `GET /api/matches/:id/leaderboard`, live WS leaderboard pushes, tests for locking, duplicates, and scoring.
- [x] **Phase 5: Fan chat** — `POST /api/matches/:id/chat` + live WS broadcast, rate limit (5 msgs / 10s per user → 429), word-list check + Gemini AI moderation (422 on abusive, fail-open if LLM fails), tests for rate limit and moderation.
- [x] **Phase 6: AI features** — Async per-ball one-line commentary (non-blocking, sent as separate WS message, cached + template fallback), `POST /api/matches/:id/ask` grounded strictly in SQL facts with no hallucinated numbers (template fallback + refusal when unanswerable), optional 3-highlight innings summary, tests.
- [x] **Phase 7: Web client (Apple-style Gen Z design)** — Mobile-first React + Vite app with dark glassmorphism, neon gradient accents, Inter/Space Grotesk typography, Framer Motion + Lenis (respecting `prefers-reduced-motion`), word-by-word hero + floating tilt live score card, scroll reveals/parallax, rolling counters, confetti + screen shake on 4/6, red flash + pulse on W, spring ball feed with colored chips, sliding tab underlines, pulsing LIVE dot, iOS-style bottom nav, auth UI, scoreboard, predictions, leaderboard, chat, Ask the match, loading/empty/error states, reconnecting banner, keyboard focus & ARIA labels.
- [x] **Phase 8: Quality and deploy** — README (setup, architecture, assumptions, exact deploy steps), contract tests for every endpoint, production build & Docker/Render config for long-running WebSockets + persistent SQLite disk, final verification.

> **Note:** Git is not installed in this environment, so `git commit` could not be executed locally. All files and `.gitignore` are ready for your first commit once Git is installed.
