import { Router, type Request, type Response, type NextFunction } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { DbInstance } from "./db.js";

export type UserRole = "fan" | "admin";

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthTokenPayload {
  sub: number;
  email: string;
  name: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: PublicUser;
    }
  }
}

const signupSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(255),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
  name: z.string().trim().min(1, "Name is required").max(80),
});

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

export function signToken(user: PublicUser, config: AppConfig): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

export function verifyToken(token: string, config: AppConfig): PublicUser | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as unknown as AuthTokenPayload;
    if (!decoded || typeof decoded.sub !== "number" || !decoded.email || !decoded.role) {
      return null;
    }
    return {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role === "admin" ? "admin" : "fan",
    };
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

export function requireAuth(config: AppConfig, db: DbInstance) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const decoded = verifyToken(token, config);
    if (!decoded) {
      res.status(401).json({ error: "Invalid or expired token" });
      return;
    }

    const row = db
      .prepare("SELECT id, email, name, role FROM users WHERE id = ?")
      .get(decoded.id) as PublicUser | undefined;

    if (!row) {
      res.status(401).json({ error: "User account no longer exists" });
      return;
    }

    req.user = row;
    next();
  };
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (req.user.role !== "admin") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  next();
}

export function createAuthRouter(db: DbInstance, config: AppConfig): Router {
  const router = Router();

  router.post("/signup", (req: Request, res: Response) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid signup input",
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const { password, name } = parsed.data;

    const existing = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(email) as { id: number } | undefined;

    if (existing) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    // Signup ALWAYS creates a 'fan' account — never honors any client-sent role.
    const result = db
      .prepare("INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, 'fan')")
      .run(email, passwordHash, name);

    const user: PublicUser = {
      id: Number(result.lastInsertRowid),
      email,
      name,
      role: "fan",
    };

    const token = signToken(user, config);
    res.status(201).json({ token, user });
  });

  router.post("/login", (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid login input",
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const row = db
      .prepare("SELECT id, email, name, role, password_hash FROM users WHERE email = ?")
      .get(email) as (PublicUser & { password_hash: string }) | undefined;

    if (!row || !bcrypt.compareSync(parsed.data.password, row.password_hash)) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const user: PublicUser = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
    };

    const token = signToken(user, config);
    res.status(200).json({ token, user });
  });

  router.get("/me", requireAuth(config, db), (req: Request, res: Response) => {
    res.status(200).json({ user: req.user });
  });

  return router;
}
