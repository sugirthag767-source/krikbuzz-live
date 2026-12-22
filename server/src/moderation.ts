import type { AppConfig } from "./config.js";

const ABUSIVE_PATTERNS: RegExp[] = [
  /\bidiot\b/i,
  /\bstupid\b/i,
  /\bmoron\b/i,
  /\btrash\b/i,
  /\bfuck(?:ing|er|ed)?\b/i,
  /\bshit(?:ty)?\b/i,
  /\basshole\b/i,
  /\bbitch\b/i,
  /\bbastard\b/i,
  /\bslut\b/i,
  /\bwhore\b/i,
  /\bkill\s+yourself\b/i,
  /\bkys\b/i,
  /\bdie\s+(?:you|loser|idiot)\b/i,
  /\bracist\b/i,
  /\bslur\b/i,
  /\bretard(?:ed)?\b/i,
  /\bcunt\b/i,
  /\bnigg(?:a|er)\b/i,
  /\bhate\s+speech\b/i,
  /\bchutiya\b/i,
  /\bmadarchod\b/i,
  /\bbhenchod\b/i,
];

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: "wordlist" | "llm" | "fail-open" | "clean";
}

export class UserRateLimiter {
  private readonly timestamps = new Map<string, number[]>();

  constructor(
    private readonly maxMessages: number = 5,
    private readonly windowMs: number = 10_000
  ) {}

  check(key: string, now: number = Date.now()): { allowed: boolean; retryAfterMs: number } {
    const cutoff = now - this.windowMs;
    const prev = this.timestamps.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxMessages) {
      const oldest = active[0];
      const retryAfterMs = Math.max(100, oldest + this.windowMs - now);
      this.timestamps.set(key, active);
      return { allowed: false, retryAfterMs };
    }

    active.push(now);
    this.timestamps.set(key, active);
    return { allowed: true, retryAfterMs: 0 };
  }

  reset(): void {
    this.timestamps.clear();
  }
}

export function checkWordList(text: string): boolean {
  const normalized = text.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
  return ABUSIVE_PATTERNS.some((pattern) => pattern.test(normalized));
}

export async function moderateMessage(
  text: string,
  config: AppConfig,
  fetchFn: typeof fetch = fetch
): Promise<ModerationResult> {
  // Step 1: fast local word-list check
  if (checkWordList(text)) {
    return {
      allowed: false,
      reason: "Message violates community guidelines (abusive language detected).",
      source: "wordlist",
    };
  }

  // Step 2: Gemini AI moderation (fail-open if unconfigured or fails)
  if (!config.geminiApiKey) {
    return { allowed: true, source: "clean" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      config.geminiModel
    )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

    const prompt = [
      "You are a strict live cricket fan-chat moderator.",
      "Reply with ONLY one word: ALLOW or BLOCK.",
      "BLOCK if the message contains harassment, hate speech, threats, slurs, severe profanity, or personal abuse.",
      "ALLOW normal sports banter, excitement, criticism of plays, and emojis.",
      `Message: ${JSON.stringify(text)}`,
    ].join("\n");

    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 8 },
      }),
    });

    if (!response.ok) {
      return { allowed: true, source: "fail-open" };
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const verdict = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim().toUpperCase() ?? "";

    if (verdict.includes("BLOCK")) {
      return {
        allowed: false,
        reason: "Message was flagged by moderation as abusive.",
        source: "llm",
      };
    }

    return { allowed: true, source: "llm" };
  } catch {
    // Requirement: allow the message if the LLM fails
    return { allowed: true, source: "fail-open" };
  } finally {
    clearTimeout(timeout);
  }
}
