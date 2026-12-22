import { motion } from "framer-motion";
import { ArrowDownRight, Radio, Sparkles, Target, TrendingUp } from "lucide-react";
import type { BallEvent, ScoreboardSnapshot } from "../lib/types";
import { RollingNumber } from "./RollingNumber";
import { BallChip } from "./BallChip";

interface HeroProps {
  scoreboard: ScoreboardSnapshot | null;
  balls: BallEvent[];
  onJumpToArena: () => void;
  onJumpToPredict: () => void;
}

const HEADLINE_WORDS = ["Live", "Cricket", "Arena"];

function Sparkline({ balls }: { balls: BallEvent[] }) {
  const pts = balls.slice(0, 12).reverse();
  const max = Math.max(6, ...pts.map((b) => b.totalRuns));
  const width = 260;
  const height = 56;
  const step = pts.length > 1 ? width / (pts.length - 1) : width;

  const d =
    pts.length > 1
      ? pts
          .map((b, i) => {
            const x = i * step;
            const y = height - 8 - (b.totalRuns / max) * (height - 16);
            return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ")
      : `M0,${height - 12} L${width},${height - 12}`;

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: "block" }} aria-hidden="true">
      <defs>
        <linearGradient id="sparkGrad" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#e5ff2e" />
        </linearGradient>
      </defs>
      <path d={d} fill="none" stroke="url(#sparkGrad)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((b, i) => {
        const x = pts.length > 1 ? i * step : width / 2;
        const y = height - 8 - (b.totalRuns / max) * (height - 16);
        return (
          <circle
            key={b.seq}
            cx={x}
            cy={y}
            r={b.isWicket ? 4.2 : b.batRuns >= 4 ? 3.6 : 2.3}
            fill={b.isWicket ? "#fb4164" : b.batRuns === 6 ? "#a855f7" : b.batRuns === 4 ? "#38bdf8" : "#e5ff2e"}
          />
        );
      })}
    </svg>
  );
}

export function Hero({ scoreboard, balls, onJumpToArena, onJumpToPredict }: HeroProps) {
  const lastBall = balls[0] ?? null;

  const cards = [
    // Card 1: Live Score Pulse
    <div key="reel-score" className="reel-card reel-card-lime">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="live-pill">
          <span className="live-dot live-dot-lime" aria-hidden="true" />
          Live · Inn {scoreboard?.innings ?? 1}
        </span>
        <span style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
          Cycle {scoreboard?.cycle ?? 1}
        </span>
      </div>
      <div>
        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: 4 }}>
          {scoreboard ? `${scoreboard.battingTeam} vs ${scoreboard.bowlingTeam}` : "India vs Australia"}
        </div>
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "2.35rem",
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1,
          }}
        >
          <RollingNumber value={scoreboard?.runs ?? 0} />
          <span style={{ color: "var(--text-dim)" }}>/</span>
          <RollingNumber value={scoreboard?.wickets ?? 0} />
          <span style={{ fontSize: "1rem", color: "var(--lime)", marginLeft: 8 }}>
            ({scoreboard?.overs ?? "0.0"})
          </span>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.76rem", color: "var(--text-muted)" }}>
        <span>Run Rate {(scoreboard?.runRate ?? 0).toFixed(2)}</span>
        <span style={{ color: "var(--lime)" }}>sub-1s WS</span>
      </div>
    </div>,

    // Card 2: Last Ball Spotlight
    <div key="reel-ball" className="reel-card reel-card-amber">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "0.74rem", fontWeight: 600, color: "#fdba74", display: "inline-flex", gap: 6, alignItems: "center" }}>
          <Radio size={13} aria-hidden="true" /> Latest Delivery
        </span>
        {lastBall && <BallChip ball={lastBall} size="sm" />}
      </div>
      <div>
        <div style={{ fontFamily: "var(--font-display)", fontSize: "1.12rem", fontWeight: 700, marginBottom: 5 }}>
          {lastBall ? `${lastBall.bowler} → ${lastBall.batter}` : "Waiting for first ball…"}
        </div>
        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {lastBall?.commentary ?? "Live AI commentary streams immediately as every delivery lands."}
        </div>
      </div>
      <div style={{ fontSize: "0.74rem", color: "var(--text-dim)" }}>
        {lastBall ? `OV ${lastBall.overLabel} · seq #${lastBall.seq}` : "Syncing feed"}
      </div>
    </div>,

    // Card 3: Momentum Sparkline
    <div key="reel-rr" className="reel-card reel-card-blue">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "0.74rem", fontWeight: 600, color: "#93c5fd", display: "inline-flex", gap: 6, alignItems: "center" }}>
          <TrendingUp size={13} aria-hidden="true" /> Live Momentum
        </span>
        <span style={{ fontSize: "0.74rem", color: "var(--text-dim)" }}>Last 12 balls</span>
      </div>
      <Sparkline balls={balls} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
        <span style={{ color: "var(--text-muted)" }}>
          4s: <strong style={{ color: "#fff" }}>{scoreboard?.fours ?? 0}</strong> · 6s:{" "}
          <strong style={{ color: "#fff" }}>{scoreboard?.sixes ?? 0}</strong>
        </span>
        <span style={{ color: "#60a5fa", fontWeight: 600 }}>
          RR {(scoreboard?.runRate ?? 0).toFixed(2)}
        </span>
      </div>
    </div>,

    // Card 4: AI Match Studio preview
    <div key="reel-ai" className="reel-card reel-card-violet">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "0.74rem", fontWeight: 600, color: "#d8b4fe", display: "inline-flex", gap: 6, alignItems: "center" }}>
          <Sparkles size={13} aria-hidden="true" /> AI Match Studio
        </span>
        <span style={{ fontSize: "0.68rem", padding: "2px 8px", borderRadius: 999, background: "#7c3aed", color: "#fff", fontWeight: 700 }}>
          NEW
        </span>
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        <div className="glass-soft" style={{ padding: "7px 10px", fontSize: "0.75rem", color: "var(--text-muted)" }}>
          “Who is the top scorer right now?”
        </div>
        <div className="glass-soft" style={{ padding: "7px 10px", fontSize: "0.76rem", borderColor: "rgba(168,85,247,0.4)", color: "#f3e8ff" }}>
          {scoreboard?.topBatter
            ? `${scoreboard.topBatter.name} leads with ${scoreboard.topBatter.runs} (${scoreboard.topBatter.balls}b)`
            : "Grounded strictly in live SQL match facts."}
        </div>
      </div>
      <div style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>Zero hallucinated numbers</div>
    </div>,

    // Card 5: Over Predictor
    <div key="reel-pred" className="reel-card reel-card-crimson">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "0.74rem", fontWeight: 600, color: "#fda4af", display: "inline-flex", gap: 6, alignItems: "center" }}>
          <Target size={13} aria-hidden="true" /> Over Predictor
        </span>
        <span style={{ fontSize: "0.74rem", color: "var(--lime)", fontWeight: 700 }}>+10 pts</span>
      </div>
      <div>
        <div style={{ fontFamily: "var(--font-display)", fontSize: "1.2rem", fontWeight: 700, marginBottom: 6 }}>
          {scoreboard?.openOverForPrediction
            ? `Predict Over ${scoreboard.openOverForPrediction}`
            : "Next window soon"}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {["0–5", "6–10", "11+"].map((b) => (
            <span
              key={b}
              style={{
                flex: 1,
                textAlign: "center",
                padding: "6px 4px",
                borderRadius: 8,
                fontSize: "0.76rem",
                fontWeight: 700,
                background: b === "6–10" ? "rgba(229,255,46,0.16)" : "rgba(255,255,255,0.06)",
                border: b === "6–10" ? "1px solid var(--lime)" : "1px solid rgba(255,255,255,0.12)",
                color: b === "6–10" ? "var(--lime)" : "#fff",
              }}
            >
              {b}
            </span>
          ))}
        </div>
      </div>
      <div style={{ fontSize: "0.73rem", color: "var(--text-dim)" }}>
        Locks automatically on ball 1
      </div>
    </div>,
  ];

  return (
    <section id="top" className="hero-editorial" aria-label="Hero showcase">
      <div className="container">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          style={{ display: "flex", justifyContent: "center" }}
        >
          <span className="hero-badge">
            <span className="hero-badge-avatar" aria-hidden="true">K</span>
            Krikbuzz Live presents
            <span className="live-dot live-dot-lime" style={{ marginLeft: 4 }} aria-hidden="true" />
          </span>
        </motion.div>

        <motion.span
          className="hero-eyebrow-serif"
          initial={{ opacity: 0, y: 18, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        >
          not just a
        </motion.span>

        <h1 className="hero-headline-lime" aria-label="Live Cricket Arena">
          {HEADLINE_WORDS.map((word, idx) => (
            <motion.span
              key={word}
              initial={{ opacity: 0, y: 34, filter: "blur(10px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{
                duration: 0.62,
                delay: 0.16 + idx * 0.09,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{ display: "inline-block", marginRight: idx < HEADLINE_WORDS.length - 1 ? "0.24em" : 0 }}
            >
              {word}
            </motion.span>
          ))}
        </h1>
      </div>

      {/* Infinite Horizontal Filmstrip Marquee */}
      <motion.div
        className="marquee-wrap"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.38, ease: [0.22, 1, 0.36, 1] }}
        aria-label="Live match highlight cards"
      >
        <div className="marquee-track">
          {cards}
          {/* Seamless duplicate track */}
          <div style={{ display: "flex", gap: 18 }} aria-hidden="true">
            {cards}
          </div>
        </div>
      </motion.div>

      <div className="container">
        <motion.p
          className="hero-sub"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.48 }}
        >
          The ultimate real-time cricket match centre — sub-second WebSockets, AI commentary,
          over-by-over predictions, and live fan chat.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.56 }}
          style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}
        >
          <motion.button
            whileTap={{ scale: 0.96 }}
            whileHover={{ y: -2 }}
            className="btn btn-lime"
            onClick={onJumpToArena}
            style={{ padding: "14px 32px", fontSize: "0.96rem" }}
          >
            Enter Live Arena
            <ArrowDownRight size={17} aria-hidden="true" />
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.96 }}
            className="btn btn-glass"
            onClick={onJumpToPredict}
          >
            Predict Next Over
          </motion.button>
        </motion.div>
      </div>
    </section>
  );
}
