import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchInfo,
  PredictionBucket,
  PredictionRecord,
  ScoreboardSnapshot,
  User,
} from "./types";

const TOKEN_KEY = "krikbuzz_token";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };

  const authToken = token ?? getStoredToken();
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(path, { ...options, headers });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // No JSON body
  }

  if (!res.ok) {
    const msg =
      data && typeof data === "object" && "error" in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }

  return data as T;
}

export const api = {
  signup(email: string, password: string, name: string) {
    return apiFetch<{ token: string; user: User }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    });
  },

  login(email: string, password: string) {
    return apiFetch<{ token: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  me(token: string) {
    return apiFetch<{ user: User }>("/api/auth/me", {}, token);
  },

  getMatch(matchId: string) {
    return apiFetch<{
      match: MatchInfo;
      scoreboard: ScoreboardSnapshot;
      latestSummary: InningsSummary | null;
    }>(`/api/matches/${encodeURIComponent(matchId)}`);
  },

  getBalls(matchId: string, since = 0) {
    return apiFetch<{ balls: BallEvent[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
    );
  },

  getLeaderboard(matchId: string) {
    return apiFetch<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
    );
  },

  getMyPredictions(matchId: string) {
    return apiFetch<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`
    );
  },

  placePrediction(matchId: string, innings: number, over: number, bucket: PredictionBucket) {
    return apiFetch<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      {
        method: "POST",
        body: JSON.stringify({ innings, over, bucket }),
      }
    );
  },

  getChat(matchId: string) {
    return apiFetch<{ messages: ChatMessage[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`
    );
  },

  sendChat(matchId: string, text: string) {
    return apiFetch<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      {
        method: "POST",
        body: JSON.stringify({ text }),
      }
    );
  },

  askMatch(matchId: string, question: string) {
    return apiFetch<{ answer: string; source?: string }>(
      `/api/matches/${encodeURIComponent(matchId)}/ask`,
      {
        method: "POST",
        body: JSON.stringify({ question }),
      }
    );
  },

  simulateBall(
    matchId: string,
    override?: Partial<{
      isLegal: boolean;
      batRuns: number;
      extraRuns: number;
      extraType: "wide" | "noball" | "bye" | null;
      isWicket: boolean;
    }>
  ) {
    return apiFetch<{ ball: BallEvent }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      {
        method: "POST",
        body: JSON.stringify(override ?? {}),
      }
    );
  },
};

export function buildWsUrl(matchId: string, since?: number): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const base = `${protocol}//${window.location.host}/ws`;
  const params = new URLSearchParams({ matchId });
  if (typeof since === "number" && since >= 0) {
    params.set("since", String(since));
  }
  return `${base}?${params.toString()}`;
}
