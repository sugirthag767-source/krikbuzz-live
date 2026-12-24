import { memo } from "react";
import { motion } from "framer-motion";
import { ArrowDownRight, Radio, Sparkles, Target, TrendingUp } from "lucide-react";
import { useLiveSelector } from "../lib/liveStore";
import { useMediaQuery } from "../lib/useMediaQuery";
import { RollingNumber } from "./RollingNumber";
import { BallChip } from "./BallChip";

interface HeroProps {
  onJumpToArena: () => void;
  onJumpToPredict: () => void;
}

const HEADLINE_WORDS = ["Live", "Cricket", "Arena"];

// Isolated leaf card: only re-renders when live scoreboard values change
const HeroScoreCard = memo(function HeroScoreCard() {
  const innings = useLiveSelector((s) => s.scoreboard?.innings ?? 1);
  const cycle = useLiveSelector((s) => s.scoreboard?.cycle ?? 1);
  const battingTeam = useLiveSelector((s) => s.scoreboard?.battingTeam ?? "India");
  const bowlingTeam = useLiveSelector((s) => s.scoreboard?.bowlingTeam ?? "Australia");
  const runs = useLiveSelector((s) => s.scoreboard?.runs ?? 0);
  const wickets = useLiveSelector((s) => s.scoreboard?.wickets ?? 0);
  const overs = useLiveSelector((s) => s.scoreboard?.overs ?? "0.0");
  const runRate = useLiveSelector((s) => s.scoreboard?.runRate ?? 0);

  return (
    <div className="reel-card reel-card-lime">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="live-pill">
          <span className="live-dot live-dot-lime" aria-hidden="true" />
          Live · Inn {innings}
        </span>
        <span style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
          Cycle {cycle}
        </span>
      </div>
      <div>
        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: 4 }}>
          {battingTeam} vs {bowlingTeam}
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
          <RollingNumber value={runs} />
          <span style={{ color: "var(--text-dim)" }}>/</span>
          <RollingNumber value={wickets} />
          <span style={{ fontSize: "1rem", color: "var(--lime)", marginLeft: 8 }}>
            ({overs})
          </span>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.76rem", color: "var(--text-muted)" }}>
        <span>Run Rate {runRate.toFixed(2)}</span>
        <span style={{ color: "var(--lime)" }}>sub-1s WS</span>
      </div>
    </div>
  );
});

// Isolated leaf card: only re-renders when latest ball or its commentary changes
const HeroLastBallCard = memo(function HeroLastBallCard() {
  const lastBall = useLiveSelector((s) => s.balls[0] ?? null);

  return (
    <div className="reel-card reel-card-amber">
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
          {lastBall?.commentary ?? "Live commentary streams immediately as every delivery lands."}
        </div>
      </div>
      <div style={{ fontSize: "0.74rem", color: "var(--text-dim)" }}>
        {lastBall ? `OV ${lastBall.overLabel} · seq #${lastBall.seq}` : "Syncing feed"}
      </div>
    </div>
  );
});

// Isolated leaf card: only re-renders when last 12 balls sequence or boundaries change
const HeroSparklineCard = memo(function HeroSparklineCard() {
  const fours = useLiveSelector((s) => s.scoreboard?.fours ?? 0);
  const sixes = useLiveSelector((s) => s.scoreboard?.sixes ?? 0);
  const runRate = useLiveSelector((s) => s.scoreboard?.runRate ?? 0);
  const balls = useLiveSelector((s) => s.balls);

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
    <div className="reel-card reel-card-blue">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "0.74rem", fontWeight: 600, color: "#93c5fd", display: "inline-flex", gap: 6, alignItems: "center" }}>
          <TrendingUp size={13} aria-hidden="true" /> Live Momentum
        </span>
        <span style={{ fontSize: "0.74rem", color: "var(--text-dim)" }}>Last 12 balls</span>
      </div>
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
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
        <span style={{ color: "var(--text-muted)" }}>
          4s: <strong style={{ color: "#fff" }}>{fours}</strong> · 6s:{" "}
          <strong style={{ color: "#fff" }}>{sixes}</strong>
        </span>
        <span style={{ color: "#60a5fa", fontWeight: 600 }}>
          RR {runRate.toFixed(2)}
        </span>
      </div>
    </div>
  );
});

// Isolated leaf card: only re-renders when top batter changes
const HeroAiStudioCard = memo(function HeroAiStudioCard() {
  const topName = useLiveSelector((s) => s.scoreboard?.topBatter?.name ?? "");
  const topRuns = useLiveSelector((s) => s.scoreboard?.topBatter?.runs ?? 0);
  const topBalls = useLiveSelector((s) => s.scoreboard?.topBatter?.balls ?? 0);

  return (
    <div className="reel-card reel-card-violet">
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
          {topName
            ? `${topName} leads with ${topRuns} (${topBalls}b)`
            : "Grounded strictly in live SQL match facts."}
        </div>
      </div>
      <div style={{ fontSize: "0.72rem", color: "var(--text-dim)" }}>Zero hallucinated numbers</div>
    </div>
  );
});

// Isolated leaf card: only re-renders when open prediction over changes
const HeroPredictorCard = memo(function HeroPredictorCard() {
  const openOver = useLiveSelector((s) => s.scoreboard?.openOverForPrediction ?? null);

  return (
    <div className="reel-card reel-card-crimson">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "0.74rem", fontWeight: 600, color: "#fda4af", display: "inline-flex", gap: 6, alignItems: "center" }}>
          <Target size={13} aria-hidden="true" /> Over Predictor
        </span>
        <span style={{ fontSize: "0.74rem", color: "var(--lime)", fontWeight: 700 }}>+10 pts</span>
      </div>
      <div>
        <div style={{ fontFamily: "var(--font-display)", fontSize: "1.2rem", fontWeight: 700, marginBottom: 6 }}>
          {openOver ? `Predict Over ${openOver}` : "Next window soon"}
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
    </div>
  );
});

const MarqueeDeck = memo(function MarqueeDeck() {
  return (
    <>
      <HeroScoreCard />
      <HeroLastBallCard />
      <HeroSparklineCard />
      <HeroAiStudioCard />
      <HeroPredictorCard />
    </>
  );
});

export const Hero = memo(function Hero({ onJumpToArena, onJumpToPredict }: HeroProps) {
  const isPhone = useMediaQuery("(max-width: 767px)");

  // Phones (< 768px): plain CSS fade-in + swipeable single card strip (no marquee loop or duplicate live DOM!)
  if (isPhone) {
    return (
      <section id="top" className="hero-editorial" aria-label="Hero showcase">
        <div className="container">
          <div className="css-fade-in is-visible" style={{ display: "flex", justifyContent: "center" }}>
            <span className="hero-badge">
              <span className="hero-badge-avatar" aria-hidden="true">K</span>
              Krikbuzz Live presents
              <span className="live-dot live-dot-lime" style={{ marginLeft: 4 }} aria-hidden="true" />
            </span>
          </div>

          <span className="hero-eyebrow-serif css-fade-in is-visible">not just a</span>

          <h1 className="hero-headline-lime css-fade-in is-visible" aria-label="Live Cricket Arena">
            Live Cricket Arena
          </h1>
        </div>

        <div className="marquee-wrap" aria-label="Live match highlight cards">
          <div className="marquee-track">
            <MarqueeDeck />
          </div>
        </div>

        <div className="container">
          <p className="hero-sub">
            The ultimate real-time cricket match centre — sub-second WebSockets, live commentary,
            over-by-over predictions, and live fan chat.
          </p>

          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-lime"
              onClick={onJumpToArena}
              style={{ padding: "14px 32px", fontSize: "0.96rem" }}
            >
              Enter Live Arena
              <ArrowDownRight size={17} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-glass" onClick={onJumpToPredict}>
              Predict Next Over
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="top" className="hero-editorial" aria-label="Hero showcase">
      <div className="container">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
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
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
        >
          not just a
        </motion.span>

        <h1 className="hero-headline-lime" aria-label="Live Cricket Arena">
          {HEADLINE_WORDS.map((word, idx) => (
            <motion.span
              key={word}
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.55,
                delay: 0.14 + idx * 0.08,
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
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.32, ease: [0.22, 1, 0.36, 1] }}
        aria-label="Live match highlight cards"
      >
        <div className="marquee-track">
          <MarqueeDeck />
          {/* Seamless duplicate track */}
          <div className="marquee-dup" aria-hidden="true">
            <MarqueeDeck />
          </div>
        </div>
      </motion.div>

      <div className="container">
        <motion.p
          className="hero-sub"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.4 }}
        >
          The ultimate real-time cricket match centre — sub-second WebSockets, live commentary,
          over-by-over predictions, and live fan chat.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.46 }}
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
});
