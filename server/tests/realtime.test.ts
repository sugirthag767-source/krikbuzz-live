import { describe, it, expect, afterEach } from "vitest";
import WebSocket from "ws";
import { startServer, type RunningServer } from "../src/index.js";
import { simulateNextBall } from "../src/simulator.js";
import { processSimulatedBallEffects } from "../src/app.js";
import { loadConfig } from "../src/config.js";

function openWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

describe("Phase 3: Realtime WebSocket hub", () => {
  let srv: RunningServer | null = null;

  afterEach(async () => {
    if (srv) {
      await srv.close();
      srv = null;
    }
  });

  it("broadcasts a new ball to 50 concurrent clients within 1 second", async () => {
    const config = loadConfig({
      port: 0,
      databasePath: ":memory:",
      enableSimulator: false,
      jwtSecret: "ws-test-secret",
    });
    srv = await startServer(config);
    const wsUrl = `ws://127.0.0.1:${srv.port}/ws?matchId=demo`;

    const clients = await Promise.all(Array.from({ length: 50 }, () => openWs(wsUrl)));
    const receivedAt: number[] = [];

    const waitAll = clients.map(
      (ws) =>
        new Promise<number>((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("Timed out waiting for ball")), 1000);
          ws.on("message", (data) => {
            const msg = JSON.parse(data.toString());
            if (msg.type === "ball") {
              clearTimeout(timeout);
              receivedAt.push(Date.now());
              resolve(msg.seq);
            }
          });
        })
    );

    const start = Date.now();
    const res = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 6, extraRuns: 0, extraType: null, isWicket: false });
    processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, res);

    const seqs = await Promise.all(waitAll);
    const elapsed = Math.max(...receivedAt) - start;

    expect(seqs).toHaveLength(50);
    expect(seqs.every((s) => s === res.event.seq)).toBe(true);
    expect(elapsed).toBeLessThan(1000);

    clients.forEach((ws) => ws.close());
  });

  it("replays missed balls on reconnect with since=<seq> in order and without duplicates", async () => {
    const config = loadConfig({
      port: 0,
      databasePath: ":memory:",
      enableSimulator: false,
      jwtSecret: "ws-reconnect-secret",
    });
    srv = await startServer(config);

    // Emit 5 initial balls
    const emitted: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 1, extraRuns: 0, extraType: null, isWicket: false });
      emitted.push(r.event.seq);
    }

    // Reconnect asking for balls after seq #2 (should receive 3, 4, 5, plus live 6)
    const since = emitted[1];
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=demo&since=${since}`);

    const seqs: number[] = [];
    const done = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Only got seqs: ${seqs.join(",")}`)), 2000);
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ball") {
          seqs.push(msg.seq);
          if (seqs.length === 4) {
            clearTimeout(timeout);
            resolve();
          }
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });

    // Immediately emit a live ball while catchup may still be running
    const live = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false });
    processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, live);

    await done;
    ws.close();

    expect(seqs).toEqual([emitted[2], emitted[3], emitted[4], live.event.seq]);
    expect(new Set(seqs).size).toBe(seqs.length); // Zero duplicates
  });

  it("disconnects a live client, lets balls pass, reconnects with since=<last seq>, and receives every missed ball in order before live ones", async () => {
    const config = loadConfig({
      port: 0,
      databasePath: ":memory:",
      enableSimulator: false,
      jwtSecret: "ws-disconnect-secret",
    });
    srv = await startServer(config);

    // 1. Connect client and receive first 2 live balls
    const ws1 = await openWs(`ws://127.0.0.1:${srv.port}/ws?matchId=demo`);
    const firstSeqs: number[] = [];
    const gotTwo = new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("Timed out waiting for initial balls")), 2000);
      ws1.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ball") {
          firstSeqs.push(msg.seq);
          if (firstSeqs.length === 2) {
            clearTimeout(t);
            resolve();
          }
        }
      });
    });

    const b1 = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 1, extraRuns: 0, extraType: null, isWicket: false });
    processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, b1);
    const b2 = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 4, extraRuns: 0, extraType: null, isWicket: false });
    processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, b2);

    await gotTwo;
    const lastSeenSeq = firstSeqs[firstSeqs.length - 1];
    expect(lastSeenSeq).toBe(b2.event.seq);

    // 2. Disconnect client
    await new Promise<void>((resolve) => {
      ws1.once("close", () => resolve());
      ws1.close();
    });

    // 3. Let 3 balls pass while client is disconnected
    const m1 = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: false });
    processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, m1);
    const m2 = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 6, extraRuns: 0, extraType: null, isWicket: false });
    processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, m2);
    const m3 = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 0, extraRuns: 0, extraType: null, isWicket: true, wicketType: "bowled" });
    processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, m3);

    // 4. Reconnect with since=<lastSeenSeq> and also emit a live ball immediately
    const ws2 = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=demo&since=${lastSeenSeq}`);
    const replayedAndLive: number[] = [];
    const gotAll = new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`Only received: ${replayedAndLive.join(",")}`)), 2500);
      ws2.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ball") {
          replayedAndLive.push(msg.seq);
          if (replayedAndLive.length === 4) {
            clearTimeout(t);
            resolve();
          }
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      ws2.once("open", () => resolve());
      ws2.once("error", reject);
    });

    const liveNext = simulateNextBall(srv.db, "demo", { isLegal: true, batRuns: 2, extraRuns: 0, extraType: null, isWicket: false });
    processSimulatedBallEffects({ db: srv.db, config, getHub: () => srv!.hub }, liveNext);

    await gotAll;
    ws2.close();

    // Every missed ball arrives strictly in order BEFORE the live ball, with zero gaps or duplicates
    expect(replayedAndLive).toEqual([m1.event.seq, m2.event.seq, m3.event.seq, liveNext.event.seq]);
    for (let i = 1; i < replayedAndLive.length; i++) {
      expect(replayedAndLive[i]).toBeGreaterThan(replayedAndLive[i - 1]);
    }
    expect(new Set(replayedAndLive).size).toBe(4);
  });
});
