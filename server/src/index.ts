import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig, type AppConfig } from "./config.js";
import { DEMO_MATCH_ID, openDatabase, seedAdmin, seedDemoMatch, type DbInstance } from "./db.js";
import { createApp, processSimulatedBallEffects, type AppDependencies } from "./app.js";
import { MatchWebSocketHub } from "./ws.js";
import { MatchSimulator } from "./simulator.js";

export interface RunningServer {
  server: http.Server;
  db: DbInstance;
  hub: MatchWebSocketHub;
  simulator: MatchSimulator;
  port: number;
  close: () => Promise<void>;
}

export async function startServer(overrides: Partial<AppConfig> = {}): Promise<RunningServer> {
  const config = loadConfig(overrides);
  const db = openDatabase(config.databasePath);
  seedAdmin(db, config);
  seedDemoMatch(db);

  let hub: MatchWebSocketHub | null = null;
  const deps: AppDependencies = {
    db,
    config,
    getHub: () => hub,
  };

  const app = createApp(deps);
  const server = http.createServer(app);
  hub = new MatchWebSocketHub(server, db);

  const simulator = new MatchSimulator(
    db,
    config.ballIntervalMs,
    {
      onBall: (result) => processSimulatedBallEffects(deps, result),
    },
    DEMO_MATCH_ID
  );

  await new Promise<void>((resolve) => {
    server.listen(config.port, () => resolve());
  });

  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : config.port;

  if (config.enableSimulator) {
    simulator.start();
  }

  const close = async () => {
    simulator.stop();
    await hub?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  };

  return { server, db, hub, simulator, port: actualPort, close };
}

// Run when invoked directly (not imported by tests)
const isMain =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  startServer()
    .then(({ port }) => {
      console.log(`Krikbuzz Live listening on http://localhost:${port}`);
    })
    .catch((err) => {
      console.error("Failed to start Krikbuzz Live:", err);
      process.exit(1);
    });
}
