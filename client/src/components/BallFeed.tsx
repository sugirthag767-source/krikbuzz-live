import { AnimatePresence, motion } from "framer-motion";
import { Activity, Radio } from "lucide-react";
import type { BallEvent } from "../lib/types";
import { BallChip } from "./BallChip";

interface BallFeedProps {
  balls: BallEvent[];
  loading: boolean;
}

export function BallFeed({ balls, loading }: BallFeedProps) {
  const recentBalls = balls.slice(0, 14);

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
            <motion.div
              key={`strip-${ball.seq}`}
              initial={{ scale: 0.65, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 24 }}
            >
              <BallChip ball={ball} size="sm" />
            </motion.div>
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
            {balls.slice(0, 35).map((ball) => (
              <motion.article
                key={ball.seq}
                initial={{ opacity: 0, y: -18, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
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
                        Generating live commentary…
                      </span>
                    )}
                  </p>
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}
