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
});
