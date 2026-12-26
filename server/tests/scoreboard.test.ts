import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  calculateScoreboard,
  computeMatchScoreboard,
  computeRunRate,
  formatOvers,
} from "../src/scoreboard.js";
import { openDatabase, seedDemoMatch } from "../src/db.js";
import { simulateNextBall } from "../src/simulator.js";

describe("Phase 2: Scoreboard maths & persistent simulator", () => {
  it("formats overs accurately using legal balls only (e.g., 27 -> 4.3)", () => {
    expect(formatOvers(0)).toBe("0.0");
    expect(formatOvers(5)).toBe("0.5");
    expect(formatOvers(6)).toBe("1.0");
    expect(formatOvers(27)).toBe("4.3");
  });

  it("computes run rate accurately", () => {
    expect(computeRunRate(0, 0)).toBe(0);
    expect(computeRunRate(10, 6)).toBe(10);
    expect(computeRunRate(45, 27)).toBe(10);
    expect(computeRunRate(38, 25)).toBe(9.12);
  });

  it("handles runs, wickets, wides, no-balls, and byes accurately", () => {
    const sb = calculateScoreboard([
      { isLegal: true, batRuns: 4 },
      { isLegal: false, extraType: "wide", extraRuns: 1 },
      { isLegal: false, extraType: "noball", extraRuns: 1, batRuns: 2 },
      { isLegal: true, extraType: "bye", extraRuns: 2 },
      { isLegal: true, batRuns: 0, isWicket: true },
      { isLegal: true, batRuns: 6 },
      { isLegal: true, batRuns: 1 },
      { isLegal: true, batRuns: 0 },
    ]);

    expect(sb.runs).toBe(17); // 4 + 1 + 3 + 2 + 0 + 6 + 1 + 0
    expect(sb.wickets).toBe(1);
    expect(sb.legalBalls).toBe(6); // wide & noball excluded
    expect(sb.overs).toBe("1.0");
    expect(sb.runRate).toBe(17);
    expect(sb.extras).toEqual({ wides: 1, noBalls: 1, byes: 2, total: 4 });
    expect(sb.fours).toBe(1);
    expect(sb.sixes).toBe(1);
  });

  it("keeps global monotonic seq even after DB close/reopen", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "krikbuzz-seq-"));
    const dbPath = path.join(tmpDir, "test.db");

    try {
      const db1 = openDatabase(dbPath);
      seedDemoMatch(db1);
      const b1 = simulateNextBall(db1, "demo", { isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false });
      const b2 = simulateNextBall(db1, "demo", { isLegal: false, batRuns: 0, extraRuns: 1, extraType: "wide", isWicket: false });
      expect(b2.event.seq).toBeGreaterThan(b1.event.seq);
      // Verify wide didn't increment legal balls
      const sb1 = computeMatchScoreboard(db1, "demo");
      expect(sb1?.legalBalls).toBe(1);
      expect(sb1?.runs).toBe(5);
      expect(sb1?.overs).toBe("0.1");
      db1.close();

      // Reopen the same SQLite DB and verify seq keeps increasing
      const db2 = openDatabase(dbPath);
      seedDemoMatch(db2);
      const b3 = simulateNextBall(db2, "demo", { isLegal: true, batRuns: 1, extraRuns: 0, extraType: null, isWicket: false });
      expect(b3.event.seq).toBeGreaterThan(b2.event.seq);
      expect(b3.event.seq).toBe(b2.event.seq + 1);
      db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("loops match cycle forever after 2 innings finish", () => {
    const db = openDatabase(":memory:");
    seedDemoMatch(db);

    // Play 5 overs of innings 1 (30 legal balls of dots)
    for (let i = 0; i < 30; i++) {
      simulateNextBall(db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: false });
    }
    let m = db.prepare("SELECT current_cycle, current_innings FROM matches WHERE id = 'demo'").get() as {
      current_cycle: number;
      current_innings: number;
    };
    expect(m.current_cycle).toBe(1);
    expect(m.current_innings).toBe(2);

    // Play 5 overs of innings 2 (30 legal balls of dots)
    for (let i = 0; i < 30; i++) {
      simulateNextBall(db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: false });
    }
    m = db.prepare("SELECT current_cycle, current_innings FROM matches WHERE id = 'demo'").get() as {
      current_cycle: number;
      current_innings: number;
    };
    expect(m.current_cycle).toBe(2);
    expect(m.current_innings).toBe(1);
    db.close();
  });

  it("increments wickets count immediately when a wicket falls (including on final ball of innings)", () => {
    const db = openDatabase(":memory:");
    seedDemoMatch(db);

    const w1 = simulateNextBall(db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: true, wicketType: "bowled" });
    expect(w1.event.isWicket).toBe(true);
    expect(w1.event.scoreboard?.wickets).toBe(1);

    // Bowl 28 dot balls (total 29 legal balls)
    for (let i = 0; i < 28; i++) {
      simulateNextBall(db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: false });
    }
    // 30th legal ball is also a wicket -> must immediately show 2 wickets on its snapshot before innings 2 starts
    const w2 = simulateNextBall(db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: true, wicketType: "caught" });
    expect(w2.event.scoreboard?.wickets).toBe(2);
    expect(w2.event.scoreboard?.overs).toBe("5.0");
    expect(w2.inningsEnded?.nextInnings).toBe(2);
    db.close();
  });
});
