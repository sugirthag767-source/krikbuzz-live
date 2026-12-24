import { memo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, Radio } from "lucide-react";
import type { BallEvent } from "../lib/types";
import { useLiveSelector } from "../lib/liveStore";
import { BallChip } from "./BallChip";

// Memoized row: commentary update for ball #425 ONLY re-renders ball #425!
const BallFeedItem = memo(function BallFeedItem({ ball }: { ball: BallEvent }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: -16, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 360, damping: 28 }}
      className="feed-item"
    >
      <BallChip ball={ball} />
      <div className="feed-item-body">
        <div className="feed-item-top">
          <span className="feed-over">
            OV {ball.overLabel} · INN {ball.innings}
          </span>
          <span style={{ fontSize: "0.7rem", color: "var(--text-dim)" }}>
            #{ball.seq}
          </span>
        </div>
        <div className="feed-matchup">
          {ball.bowler} to {ball.batter}
          {ball.isWicket && (
            <span style={{ color: "#fb7185", marginLeft: 8, fontSize: "0.76rem", fontWeight: 700 }}>
              WICKET!
            </span>
          )}
          {ball.extraType && (
            <span style={{ color: "var(--lime)", marginLeft: 8, fontSize: "0.74rem", fontWeight: 700 }}>
              {ball.extraType.toUpperCase()}
            </span>
          )}
        </div>
        <p className="feed-commentary">
          {ball.commentary ?? (
            <span style={{ color: "var(--text-dim)", fontStyle: "italic" }}>
              Updating commentary…
            </span>
          )}
        </p>
      </div>
    </motion.article>
  );
});

const StripChip = memo(function StripChip({ ball }: { ball: BallEvent }) {
  return (
    <motion.div
      initial={{ scale: 0.72, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 26 }}
    >
      <BallChip ball={ball} size="sm" />
    </motion.div>
  );
});

export const BallFeed = memo(function BallFeed() {
  const balls = useLiveSelector((s) => s.balls);
  const loading = useLiveSelector((s) => s.loading);
  const recentBalls = balls.slice(0, 14);
  const visibleBalls = balls.slice(0, 35);

  return (
    <section className="panel-embedded" aria-label="Ball-by-ball commentary feed">
      <div className="panel-header">
        <h3 className="panel-title">
          <Radio size={16} color="#e5ff2e" aria-hidden="true" />
          Ball-by-Ball Commentary
        </h3>
        <span style={{ fontSize: "0.76rem", color: "var(--text-dim)" }}>
          {balls.length} balls synced
        </span>
      </div>

      {recentBalls.length > 0 && (
        <div className="recent-strip" aria-label="Recent deliveries">
          {recentBalls.map((ball) => (
            <StripChip key={`strip-${ball.seq}`} ball={ball} />
          ))}
        </div>
      )}

      {loading ? (
        <div style={{ display: "grid", gap: 10 }}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton" style={{ height: 70 }} />
          ))}
        </div>
      ) : balls.length === 0 ? (
        <div className="glass-soft" style={{ padding: 26, textAlign: "center", color: "var(--text-muted)" }}>
          <Activity size={24} style={{ opacity: 0.5, marginBottom: 6 }} aria-hidden="true" />
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Waiting for the first ball</div>
          <div style={{ fontSize: "0.82rem", color: "var(--text-dim)" }}>
            Deliveries stream here automatically every few seconds.
          </div>
        </div>
      ) : (
        <div className="feed-list" role="log" aria-live="polite" aria-label="Live deliveries">
          <AnimatePresence initial={false}>
            {visibleBalls.map((ball) => (
              <BallFeedItem key={ball.seq} ball={ball} />
            ))}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
});
