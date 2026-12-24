import { memo } from "react";
import { motion } from "framer-motion";
import { ShieldCheck, Sparkles, Trophy } from "lucide-react";
import type { User } from "../lib/types";
import { useLiveSelector } from "../lib/liveStore";
import { RollingNumber } from "./RollingNumber";

interface ScoreboardProps {
  user: User | null;
  onAdminSimulate: (
    override?: Partial<{
      batRuns: number;
      extraType: "wide" | "noball" | "bye";
      isWicket: boolean;
      isLegal: boolean;
      extraRuns: number;
    }>
  ) => void;
  simulating: boolean;
}

export const Scoreboard = memo(function Scoreboard({
  user,
  onAdminSimulate,
  simulating,
}: ScoreboardProps) {
  const scoreboard = useLiveSelector((s) => s.scoreboard);
  const summary = useLiveSelector((s) => s.summary);

  if (!scoreboard) return null;

  return (
    <section className="scoreboard-card" aria-label="Live scoreboard">
      <div className="scoreboard-top">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
            <span className="live-pill">
              <span className="live-dot live-dot-lime" aria-hidden="true" />
              LIVE
            </span>
            <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: 600 }}>
              Innings {scoreboard.innings} · Cycle {scoreboard.cycle} · T{scoreboard.oversPerInnings}
            </span>
          </div>

          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "1.08rem",
              fontWeight: 700,
              margin: "0 0 8px",
              color: "var(--text-muted)",
            }}
          >
            <span style={{ color: "#fff" }}>{scoreboard.battingTeam}</span> vs{" "}
            {scoreboard.bowlingTeam}
          </h3>

          <div className="scoreboard-score" aria-live="polite" aria-atomic="true">
            <RollingNumber value={scoreboard.runs} />
            <span style={{ color: "var(--text-dim)" }}>/</span>
            <RollingNumber value={scoreboard.wickets} />
            <span
              style={{
                fontSize: "clamp(1.05rem, 2.3vw, 1.45rem)",
                color: "var(--lime)",
                marginLeft: 12,
                fontWeight: 600,
              }}
            >
              <RollingNumber value={scoreboard.overs} /> ov
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
          {scoreboard.target !== null && (
            <div
              className="glass-soft"
              style={{ padding: "8px 14px", textAlign: "right", borderColor: "rgba(229,255,46,0.32)" }}
            >
              <div className="stat-label">Target</div>
              <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, color: "var(--lime)" }}>
                {scoreboard.target}
                <span style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginLeft: 6 }}>
                  (need {Math.max(0, scoreboard.target - scoreboard.runs)})
                </span>
              </div>
            </div>
          )}
          {scoreboard.firstInnings && (
            <div style={{ fontSize: "0.78rem", color: "var(--text-dim)" }}>
              {scoreboard.firstInnings.team}: {scoreboard.firstInnings.runs}/{scoreboard.firstInnings.wickets} (
              {scoreboard.firstInnings.overs})
            </div>
          )}
        </div>
      </div>

      <div className="scoreboard-meta">
        <div className="stat-chip">
          <span className="stat-label">Run Rate</span>
          <span className="stat-value">
            <RollingNumber value={scoreboard.runRate.toFixed(2)} />
          </span>
        </div>
        <div className="stat-chip">
          <span className="stat-label">4s / 6s</span>
          <span className="stat-value">
            {scoreboard.fours} / {scoreboard.sixes}
          </span>
        </div>
        <div className="stat-chip">
          <span className="stat-label">Extras</span>
          <span className="stat-value" title={`Wides: ${scoreboard.extras.wides}, No-balls: ${scoreboard.extras.noBalls}, Byes: ${scoreboard.extras.byes}`}>
            {scoreboard.extras.total}
            <span style={{ fontSize: "0.7rem", color: "var(--text-dim)", marginLeft: 5 }}>
              ({scoreboard.extras.wides}w {scoreboard.extras.noBalls}nb {scoreboard.extras.byes}b)
            </span>
          </span>
        </div>
        {scoreboard.topBatter && (
          <div className="stat-chip">
            <span className="stat-label">Top Batter</span>
            <span className="stat-value" style={{ fontSize: "0.88rem" }}>
              {scoreboard.topBatter.name}{" "}
              <span style={{ color: "var(--lime)" }}>
                {scoreboard.topBatter.runs}({scoreboard.topBatter.balls})
              </span>
            </span>
          </div>
        )}
        {scoreboard.topBowler && (
          <div className="stat-chip">
            <span className="stat-label">Top Bowler</span>
            <span className="stat-value" style={{ fontSize: "0.88rem" }}>
              {scoreboard.topBowler.name}{" "}
              <span style={{ color: "#60a5fa" }}>
                {scoreboard.topBowler.wickets}/{scoreboard.topBowler.runs}
              </span>
            </span>
          </div>
        )}
      </div>

      {summary && summary.highlights.length > 0 && (
        <div
          className="glass-soft"
          style={{
            marginTop: 16,
            padding: 13,
            borderColor: "rgba(124, 58, 237, 0.35)",
            background: "linear-gradient(135deg, rgba(124,58,237,0.1), rgba(37,99,235,0.06))",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.74rem",
              fontWeight: 700,
              color: "#d8b4fe",
              marginBottom: 7,
              textTransform: "uppercase",
              letterSpacing: "0.07em",
            }}
          >
            <Sparkles size={13} aria-hidden="true" />
            Innings {summary.innings} Highlights (Cycle {summary.cycle})
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 3, fontSize: "0.82rem", color: "var(--text-muted)" }}>
            {summary.highlights.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {user?.role === "admin" && (
        <div
          style={{
            marginTop: 16,
            paddingTop: 13,
            borderTop: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: "0.74rem",
              fontWeight: 700,
              color: "var(--lime)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginRight: 4,
            }}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            Admin Sim
          </span>
          <motion.button whileTap={{ scale: 0.95 }} className="btn btn-glass btn-sm" disabled={simulating} onClick={() => onAdminSimulate()}>
            Next Ball
          </motion.button>
          <motion.button whileTap={{ scale: 0.95 }} className="btn btn-glass btn-sm" disabled={simulating} onClick={() => onAdminSimulate({ isLegal: true, batRuns: 4 })}>
            Force 4
          </motion.button>
          <motion.button whileTap={{ scale: 0.95 }} className="btn btn-glass btn-sm" disabled={simulating} onClick={() => onAdminSimulate({ isLegal: true, batRuns: 6 })}>
            Force 6
          </motion.button>
          <motion.button whileTap={{ scale: 0.95 }} className="btn btn-glass btn-sm" disabled={simulating} onClick={() => onAdminSimulate({ isLegal: true, batRuns: 0, isWicket: true })}>
            Force W
          </motion.button>
          <motion.button whileTap={{ scale: 0.95 }} className="btn btn-glass btn-sm" disabled={simulating} onClick={() => onAdminSimulate({ isLegal: false, extraType: "wide", extraRuns: 1 })}>
            Wide
          </motion.button>
        </div>
      )}

      {scoreboard.matchSummary && (
        <div className="alert alert-ok" style={{ marginTop: 14, fontWeight: 600 }}>
          <Trophy size={15} aria-hidden="true" />
          {scoreboard.matchSummary}
        </div>
      )}
    </section>
  );
});
