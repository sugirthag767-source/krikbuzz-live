import dotenv from "dotenv";

dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  databasePath: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  adminEmail: string;
  adminPassword: string;
  adminName: string;
  ballIntervalMs: number;
  geminiApiKey: string;
  geminiModel: string;
  clientOrigin: string;
  enableSimulator: boolean;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const ballIntervalMsRaw = Number(process.env.BALL_INTERVAL_MS ?? "2500");
  const ballIntervalMs = Number.isFinite(ballIntervalMsRaw) && ballIntervalMsRaw > 0
    ? ballIntervalMsRaw
    : 2500;

  const config: AppConfig = {
    port: Number(process.env.PORT ?? "3001"),
    nodeEnv,
    isProduction: nodeEnv === "production",
    databasePath: process.env.DATABASE_PATH ?? "./data/krikbuzz.db",
    jwtSecret: process.env.JWT_SECRET ?? "dev-only-change-me-krikbuzz-secret",
    jwtExpiresIn: "7d",
    adminEmail: (process.env.ADMIN_EMAIL ?? "admin@krikbuzz.live").trim().toLowerCase(),
    adminPassword: process.env.ADMIN_PASSWORD ?? "Admin@12345",
    adminName: process.env.ADMIN_NAME ?? "Match Admin",
    ballIntervalMs,
    geminiApiKey: (process.env.GEMINI_API_KEY ?? "").trim(),
    geminiModel: (process.env.GEMINI_MODEL ?? "gemini-2.0-flash").trim(),
    clientOrigin: (process.env.CLIENT_ORIGIN ?? "").trim(),
    enableSimulator: true,
    ...overrides,
  };

  if (config.isProduction && !process.env.JWT_SECRET && !overrides.jwtSecret) {
    console.warn("[config] WARNING: JWT_SECRET is not set in production; set a strong random secret.");
  }
  if (config.isProduction && !process.env.ADMIN_PASSWORD && !overrides.adminPassword) {
    console.warn("[config] WARNING: ADMIN_PASSWORD is not set in production; set a strong admin password.");
  }

  return config;
}
