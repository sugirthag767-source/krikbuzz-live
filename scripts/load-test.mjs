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
    }, 8000);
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

async function run() {
  console.log(`Opening ${CLIENT_COUNT} WebSocket clients to ${WS_URL} for ${DURATION_MS / 1000}s...`);
  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, i) => openClient(i))
  );
  console.log(`Connected ${clients.length}/${CLIENT_COUNT} clients. Listening...`);

  /** @type {Map<number, { firstAt: number, delays: number[], count: number }>} */
  const balls = new Map();
  let globalMaxDelay = 0;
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
        entry = { firstAt: receivedAt, delays: [], count: 0 };
        balls.set(msg.seq, entry);
      }

      // Use server-stamped emittedAt if available; fallback to spread from first client receipt
      const originTs = typeof msg.emittedAt === "number" ? msg.emittedAt : entry.firstAt;
      const delay = Math.max(0, receivedAt - originTs);
      entry.delays.push(delay);
      entry.count += 1;
      totalDeliveries += 1;
      if (delay > globalMaxDelay) {
        globalMaxDelay = delay;
      }
    });
  });

  await new Promise((resolve) => setTimeout(resolve, DURATION_MS));

  for (const ws of clients) {
    ws.close();
  }

  console.log("\n--- Per-Ball Delivery Delay Report ---");
  const sortedSeqs = Array.from(balls.keys()).sort((a, b) => a - b);
  let missedDeliveries = 0;
  for (const seq of sortedSeqs) {
    const entry = balls.get(seq);
    const min = Math.min(...entry.delays);
    const max = Math.max(...entry.delays);
    const avg = entry.delays.reduce((s, v) => s + v, 0) / entry.delays.length;
    if (entry.count < CLIENT_COUNT) missedDeliveries += CLIENT_COUNT - entry.count;
    console.log(
      `seq=${seq}  clients=${entry.count}/${CLIENT_COUNT}  min=${min}ms  avg=${avg.toFixed(1)}ms  max=${max}ms`
    );
  }

  console.log("\n--- Summary ---");
  console.log(`Balls observed: ${sortedSeqs.length}`);
  console.log(`Total client deliveries: ${totalDeliveries}`);
  console.log(`Missing deliveries: ${missedDeliveries}`);
  console.log(`Socket errors: ${errors}`);
  console.log(`MAX delay across all clients & balls: ${globalMaxDelay}ms`);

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
