import WebSocket from "ws";

const WS_URL = process.env.LOAD_TEST_URL ?? "ws://localhost:3001/ws?matchId=demo";
const CLIENT_COUNT = Number(process.env.LOAD_TEST_CLIENTS ?? "50");
const DURATION_MS = Number(process.env.LOAD_TEST_DURATION_MS ?? "60000");

function openClient(index) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    const timeout = setTimeout(() => {
      ws.terminate();
      reject(new Error(`Client ${index} timed out connecting`));
    }, 10000);
    ws.once("open", () => {
      clearTimeout(timeout);
      resolve(ws);
    });
    ws.once("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

/**
 * Measures clock offset (localNow - serverNow) using ping/pong (3 samples, pick lowest RTT)
 * so remote server tests are not distorted by local PC clock drift.
 */
async function measureClockOffset(ws) {
  let best = { rtt: Infinity, offsetMs: 0 };

  for (let i = 0; i < 3; i++) {
    const sample = await new Promise((resolve) => {
      const t0 = Date.now();
      const timeout = setTimeout(() => resolve(null), 3000);
      const onMsg = (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === "pong" && typeof msg.ts === "number") {
            clearTimeout(timeout);
            ws.off("message", onMsg);
            const t1 = Date.now();
            const rtt = t1 - t0;
            const estimatedServerNow = msg.ts + rtt / 2;
            resolve({ rtt, offsetMs: Math.round(t1 - estimatedServerNow) });
          }
        } catch {
          // ignore
        }
      };
      ws.on("message", onMsg);
      ws.send(JSON.stringify({ type: "ping" }));
    });
    if (sample && sample.rtt < best.rtt) {
      best = sample;
    }
  }

  return best.rtt === Infinity ? { rtt: 0, offsetMs: 0 } : best;
}

async function run() {
  console.log(`Opening ${CLIENT_COUNT} WebSocket clients to ${WS_URL} for ${DURATION_MS / 1000}s...`);
  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, i) => openClient(i))
  );
  console.log(`Connected ${clients.length}/${CLIENT_COUNT} clients.`);

  const clock = await measureClockOffset(clients[0]);
  console.log(
    `Clock sync via ping/pong: RTT=${clock.rtt}ms, local-vs-server offset=${clock.offsetMs}ms`
  );
  console.log("Listening...\n");

  /** @type {Map<number, { firstAt: number, delays: number[], spreads: number[], count: number }>} */
  const balls = new Map();
  let globalMaxDelay = 0;
  let globalMaxSpread = 0;
  let totalDeliveries = 0;
  let errors = 0;

  clients.forEach((ws) => {
    ws.on("error", () => {
      errors += 1;
    });
    ws.on("message", (raw) => {
      const receivedAt = Date.now();
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type !== "ball") return;

      let entry = balls.get(msg.seq);
      if (!entry) {
        entry = { firstAt: receivedAt, delays: [], spreads: [], count: 0 };
        balls.set(msg.seq, entry);
      }

      const spread = Math.max(0, receivedAt - entry.firstAt);
      const delay =
        typeof msg.emittedAt === "number"
          ? Math.max(0, receivedAt - clock.offsetMs - msg.emittedAt)
          : spread;

      entry.delays.push(delay);
      entry.spreads.push(spread);
      entry.count += 1;
      totalDeliveries += 1;
      if (delay > globalMaxDelay) globalMaxDelay = delay;
      if (spread > globalMaxSpread) globalMaxSpread = spread;
    });
  });

  await new Promise((resolve) => setTimeout(resolve, DURATION_MS));

  for (const ws of clients) {
    ws.close();
  }

  console.log("--- Per-Ball Delivery Delay Report (clock-adjusted) ---");
  const sortedSeqs = Array.from(balls.keys()).sort((a, b) => a - b);
  let missedDeliveries = 0;
  for (const seq of sortedSeqs) {
    const entry = balls.get(seq);
    const min = Math.min(...entry.delays);
    const max = Math.max(...entry.delays);
    const avg = entry.delays.reduce((s, v) => s + v, 0) / entry.delays.length;
    const spread = Math.max(...entry.spreads);
    if (entry.count < CLIENT_COUNT) missedDeliveries += CLIENT_COUNT - entry.count;
    console.log(
      `seq=${seq}  clients=${entry.count}/${CLIENT_COUNT}  min=${min}ms  avg=${avg.toFixed(1)}ms  max=${max}ms  spread=${spread}ms`
    );
  }

  console.log("\n--- Summary ---");
  console.log(`Balls observed: ${sortedSeqs.length}`);
  console.log(`Total client deliveries: ${totalDeliveries}`);
  console.log(`Missing deliveries: ${missedDeliveries}`);
  console.log(`Socket errors: ${errors}`);
  console.log(`MAX clock-adjusted delay across all clients & balls: ${globalMaxDelay}ms`);
  console.log(`MAX fan-out spread (first client -> last client): ${globalMaxSpread}ms`);

  if (sortedSeqs.length === 0 || globalMaxDelay >= 1000 || errors > 0) {
    console.error("LOAD TEST FAILED");
    process.exit(1);
  }
  console.log("LOAD TEST PASSED (< 1000ms max delay)");
}

run().catch((err) => {
  console.error("Load test error:", err);
  process.exit(1);
});
