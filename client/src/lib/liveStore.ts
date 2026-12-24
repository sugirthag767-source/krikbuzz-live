import { useSyncExternalStore } from "react";
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  PredictionRecord,
  ScoreboardSnapshot,
} from "./types";

export interface LiveState {
  scoreboard: ScoreboardSnapshot | null;
  balls: BallEvent[];
  summary: InningsSummary | null;
  leaderboard: LeaderboardEntry[];
  myPredictions: PredictionRecord[];
  chatMessages: ChatMessage[];
  loading: boolean;
  initialLoaded: boolean;
  loadError: string | null;
  reconnecting: boolean;
}

type Listener = () => void;

const initialState: LiveState = {
  scoreboard: null,
  balls: [],
  summary: null,
  leaderboard: [],
  myPredictions: [],
  chatMessages: [],
  loading: true,
  initialLoaded: false,
  loadError: null,
  reconnecting: false,
};

let state: LiveState = initialState;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export const liveStore = {
  getState(): LiveState {
    return state;
  },

  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  setInitialData(payload: {
    scoreboard: ScoreboardSnapshot;
    balls: BallEvent[];
    summary: InningsSummary | null;
    leaderboard: LeaderboardEntry[];
    chatMessages: ChatMessage[];
  }): void {
    state = {
      ...state,
      scoreboard: payload.scoreboard,
      balls: payload.balls,
      summary: payload.summary,
      leaderboard: payload.leaderboard,
      chatMessages: payload.chatMessages,
      loading: false,
      initialLoaded: true,
      loadError: null,
    };
    emit();
  },

  setLoading(loading: boolean): void {
    if (state.loading === loading) return;
    state = { ...state, loading };
    emit();
  },

  setLoadError(loadError: string | null): void {
    if (state.loadError === loadError && !state.loading) return;
    state = { ...state, loadError, loading: false };
    emit();
  },

  setReconnecting(reconnecting: boolean): void {
    if (state.reconnecting === reconnecting) return;
    state = { ...state, reconnecting };
    emit();
  },

  setScoreboard(scoreboard: ScoreboardSnapshot): void {
    state = { ...state, scoreboard };
    emit();
  },

  prependBall(ball: BallEvent): void {
    const nextBalls = [ball, ...state.balls].slice(0, 120);
    state = {
      ...state,
      balls: nextBalls,
      scoreboard: ball.scoreboard ?? state.scoreboard,
    };
    emit();
  },

  updateBallCommentary(seq: number, commentary: string): void {
    const idx = state.balls.findIndex((b) => b.seq === seq);
    if (idx === -1) return;
    const current = state.balls[idx];
    if (current.commentary === commentary) return;
    const nextBalls = state.balls.slice();
    nextBalls[idx] = { ...current, commentary };
    state = { ...state, balls: nextBalls };
    emit();
  },

  setSummary(summary: InningsSummary | null): void {
    state = { ...state, summary };
    emit();
  },

  setLeaderboard(leaderboard: LeaderboardEntry[]): void {
    state = { ...state, leaderboard };
    emit();
  },

  setMyPredictions(myPredictions: PredictionRecord[]): void {
    state = { ...state, myPredictions };
    emit();
  },

  setChatMessages(chatMessages: ChatMessage[]): void {
    state = { ...state, chatMessages };
    emit();
  },

  appendChatMessage(message: ChatMessage): void {
    if (state.chatMessages.some((m) => m.id === message.id)) return;
    state = {
      ...state,
      chatMessages: [...state.chatMessages, message].slice(-80),
    };
    emit();
  },
};

export function useLiveSelector<T>(selector: (s: LiveState) => T): T {
  return useSyncExternalStore(
    liveStore.subscribe,
    () => selector(liveStore.getState()),
    () => selector(initialState)
  );
}
