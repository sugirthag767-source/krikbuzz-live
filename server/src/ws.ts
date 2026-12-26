import type { Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import type { DbInstance } from "./db.js";
import { ballRecordToEvent, type BallEvent, type BallRecord } from "./scoreboard.js";

interface ClientEntry {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  buffer: BallEvent[];
  sentSeqs: Set<number>;
}

export class MatchWebSocketHub {
  private readonly wss: WebSocketServer;
  private readonly clients = new Set<ClientEntry>();
  private readonly matchClients = new Map<string, Set<ClientEntry>>();

  constructor(
    server: HttpServer,
    private readonly db: DbInstance
  ) {
    this.wss = new WebSocketServer({ server, path: "/ws" });

    this.wss.on("connection", (ws, req) => {
      this.handleConnection(ws, req.url ?? "/ws");
    });
  }

  private handleConnection(ws: WebSocket, rawUrl: string): void {
    const url = new URL(rawUrl, "http://localhost");
    const matchId = (url.searchParams.get("matchId") ?? "demo").trim() || "demo";
    const sinceParam = url.searchParams.get("since");
    const hasSince = sinceParam !== null && sinceParam !== "";
    const sinceSeq = hasSince ? Math.max(0, Number.parseInt(sinceParam, 10) || 0) : null;

    const entry: ClientEntry = {
      ws,
      matchId,
      replaying: hasSince,
      buffer: [],
      sentSeqs: new Set<number>(),
    };

    this.registerClient(entry);

    ws.on("close", () => this.unregisterClient(entry));
    ws.on("error", () => this.unregisterClient(entry));

    ws.on("message", (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg?.type === "ping") {
          this.sendJson(ws, { type: "pong", ts: Date.now() });
        }
      } catch {
        // Ignore malformed client pings
      }
    });

    // Acknowledge connection immediately
    this.sendJson(ws, {
      type: "connected",
      matchId,
      since: sinceSeq,
    });

    if (sinceSeq !== null) {
      this.replayMissedAndFlush(entry, sinceSeq);
    }
  }

  /**
   * Buffer-then-catchup protocol:
   * 1. Client starts with replaying=true, so any live ball arriving during catch-up goes into entry.buffer.
   * 2. Query every missed ball after sinceSeq in ascending order and send them.
   * 3. Flush buffered live balls in order, skipping any duplicate seq.
   * 4. Switch replaying=false for direct low-latency fan-out.
   */
  private replayMissedAndFlush(entry: ClientEntry, sinceSeq: number): void {
    try {
      const missed = this.db
        .prepare("SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC")
        .all(entry.matchId, sinceSeq) as BallRecord[];

      for (const row of missed) {
        if (entry.ws.readyState !== WebSocket.OPEN) break;
        if (!entry.sentSeqs.has(row.seq)) {
          entry.sentSeqs.add(row.seq);
          this.sendJson(entry.ws, ballRecordToEvent(row));
        }
      }

      // Sort and flush buffered live balls, skipping duplicates
      entry.buffer.sort((a, b) => a.seq - b.seq);
      while (entry.buffer.length > 0 && entry.ws.readyState === WebSocket.OPEN) {
        const buffered = entry.buffer.shift()!;
        if (!entry.sentSeqs.has(buffered.seq)) {
          entry.sentSeqs.add(buffered.seq);
          this.sendJson(entry.ws, buffered);
        }
      }

      entry.replaying = false;
      // Keep sentSeqs bounded for long-lived connections
      if (entry.sentSeqs.size > 500) {
        const recent = Array.from(entry.sentSeqs).slice(-200);
        entry.sentSeqs = new Set(recent);
      }
    } catch (err) {
      console.error("[ws] Replay error:", err);
      entry.replaying = false;
    }
  }

  private registerClient(entry: ClientEntry): void {
    this.clients.add(entry);
    let group = this.matchClients.get(entry.matchId);
    if (!group) {
      group = new Set<ClientEntry>();
      this.matchClients.set(entry.matchId, group);
    }
    group.add(entry);
  }

  private unregisterClient(entry: ClientEntry): void {
    this.clients.delete(entry);
    const group = this.matchClients.get(entry.matchId);
    if (group) {
      group.delete(entry);
      if (group.size === 0) {
        this.matchClients.delete(entry.matchId);
      }
    }
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  broadcastBall(matchId: string, event: BallEvent): void {
    const group = this.matchClients.get(matchId);
    if (!group || group.size === 0) return;

    // Attach emit timestamp and serialize ONCE outside the client loop (zero DB work here).
    const payload = { ...event, emittedAt: Date.now() };
    const json = JSON.stringify(payload);

    for (const entry of group) {
      if (entry.ws.readyState !== WebSocket.OPEN) continue;

      if (entry.replaying) {
        entry.buffer.push(event);
        continue;
      }

      if (entry.sentSeqs.has(event.seq)) continue;
      entry.sentSeqs.add(event.seq);
      if (entry.sentSeqs.size > 500) {
        const oldest = entry.sentSeqs.values().next().value;
        if (oldest !== undefined) entry.sentSeqs.delete(oldest);
      }
      entry.ws.send(json);
    }
  }

  broadcastEvent(matchId: string, payload: Record<string, unknown>): void {
    const group = this.matchClients.get(matchId);
    if (!group || group.size === 0) return;

    const json = JSON.stringify(payload);
    for (const entry of group) {
      if (entry.ws.readyState === WebSocket.OPEN) {
        entry.ws.send(json);
      }
    }
  }

  getClientCount(matchId?: string): number {
    if (matchId) return this.matchClients.get(matchId)?.size ?? 0;
    return this.clients.size;
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      for (const entry of this.clients) {
        entry.ws.close();
      }
      this.clients.clear();
      this.matchClients.clear();
      this.wss.close(() => resolve());
    });
  }
}
