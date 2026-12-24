import { memo } from "react";
import { motion } from "framer-motion";
import { useLiveSelector } from "../lib/liveStore";

interface LeaderboardPanelProps {
  currentUserId?: number;
}

export const LeaderboardPanel = memo(function LeaderboardPanel({
  currentUserId,
}: LeaderboardPanelProps) {
  const entries = useLiveSelector((s) => s.leaderboard);
  const loading = useLiveSelector((s) => s.loading);

  return (
    <div className="panel-embedded" aria-label="Live prediction leaderboard">
      {loading ? (
        <div style={{ display: "grid", gap: 8 }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton" style={{ height: 46 }} />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="glass-soft" style={{ padding: 18, textAlign: "center", fontSize: "0.84rem", color: "var(--text-muted)" }}>
          No predictions scored yet. Place the first pick to claim #1!
        </div>
      ) : (
        <div style={{ display: "grid", gap: 7, maxHeight: 280, overflowY: "auto" }}>
          {entries.map((entry) => {
            const rankClass =
              entry.rank === 1
                ? "lb-rank-1"
                : entry.rank === 2
                ? "lb-rank-2"
                : entry.rank === 3
                ? "lb-rank-3"
                : "";
            const isMe = entry.userId === currentUserId;
            return (
              <motion.div
                layout="position"
                key={entry.userId}
                className="lb-row"
                style={{
                  borderColor: isMe ? "rgba(229,255,46,0.45)" : undefined,
                  background: isMe ? "rgba(229,255,46,0.08)" : undefined,
                }}
              >
                <div className={`lb-rank ${rankClass}`}>{entry.rank}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: "0.86rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {entry.name} {isMe && <span style={{ color: "var(--lime)", fontSize: "0.72rem" }}>(You)</span>}
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>
                    {entry.exactHits} exact · {entry.adjacentHits} close · {entry.predictions} picks
                  </div>
                </div>
                <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1rem", color: "var(--lime)" }}>
                  {entry.points}
                  <span style={{ fontSize: "0.68rem", color: "var(--text-dim)", marginLeft: 2 }}>pts</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
});

export default LeaderboardPanel;
