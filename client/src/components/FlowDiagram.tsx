import { memo, useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { useLiveSelector } from "../lib/liveStore";
import { useMediaQuery } from "../lib/useMediaQuery";

interface FlowDiagramProps {
  onPredictClick: () => void;
}

const LiveBallCount = memo(function LiveBallCount() {
  const count = useLiveSelector((s) => s.scoreboard?.lastSeq ?? s.balls.length);
  return <span>{count} balls synced via WS</span>;
});

const DesktopFlowSvg = memo(function DesktopFlowSvg({
  targetRef,
}: {
  targetRef: React.RefObject<HTMLElement>;
}) {
  const { scrollYProgress } = useScroll({
    target: targetRef,
    offset: ["start 85%", "center 48%"],
  });

  const leftPathLength = useTransform(scrollYProgress, [0, 0.55], [0, 1]);
  const rightPathLength = useTransform(scrollYProgress, [0.42, 1], [0, 1]);

  return (
    <svg
      className="flow-svg"
      viewBox="0 0 900 300"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {/* Base dark guide lines */}
      <path d="M 190 150 C 275 150, 290 52, 360 52" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
      <path d="M 190 150 L 360 150" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
      <path d="M 190 150 C 275 150, 290 248, 360 248" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />

      <path d="M 540 52 C 610 52, 625 150, 710 150" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
      <path d="M 540 150 L 710 150" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
      <path d="M 540 248 C 610 248, 625 150, 710 150" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />

      {/* Animated electric blue strokes (left half) */}
      <motion.path
        d="M 190 150 C 275 150, 290 52, 360 52"
        fill="none"
        stroke="#3b82f6"
        strokeWidth="2.4"
        strokeLinecap="round"
        style={{ pathLength: leftPathLength }}
      />
      <motion.path
        d="M 190 150 L 360 150"
        fill="none"
        stroke="#3b82f6"
        strokeWidth="2.4"
        strokeLinecap="round"
        style={{ pathLength: leftPathLength }}
      />
      <motion.path
        d="M 190 150 C 275 150, 290 248, 360 248"
        fill="none"
        stroke="#3b82f6"
        strokeWidth="2.4"
        strokeLinecap="round"
        style={{ pathLength: leftPathLength }}
      />

      {/* Animated Acid Lime strokes (right half) */}
      <motion.path
        d="M 540 52 C 610 52, 625 150, 710 150"
        fill="none"
        stroke="#e5ff2e"
        strokeWidth="2.4"
        strokeLinecap="round"
        style={{ pathLength: rightPathLength }}
      />
      <motion.path
        d="M 540 150 L 710 150"
        fill="none"
        stroke="#e5ff2e"
        strokeWidth="2.4"
        strokeLinecap="round"
        style={{ pathLength: rightPathLength }}
      />
      <motion.path
        d="M 540 248 C 610 248, 625 150, 710 150"
        fill="none"
        stroke="#e5ff2e"
        strokeWidth="2.4"
        strokeLinecap="round"
        style={{ pathLength: rightPathLength }}
      />
    </svg>
  );
});

const CENTER_NODES = [
  { title: "Live Ball Feed", sub: "live-count" as const },
  { title: "Live Commentary", sub: "Non-blocking per-ball line" },
  { title: "Predict Next Over", sub: "10 pts exact · 3 pts close" },
];

export const FlowDiagram = memo(function FlowDiagram({ onPredictClick }: FlowDiagramProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const isPhone = useMediaQuery("(max-width: 767px)");

  // Phones (< 768px): plain HTML + CSS fade-in (no scroll-linked SVG or Framer Motion observers!)
  if (isPhone) {
    return (
      <section
        id="how-it-works"
        ref={sectionRef}
        className="flow-section"
        aria-label="How Krikbuzz Live works"
      >
        <div className="container">
          <h2 className="flow-watermark">HOW IT WORKS?</h2>

          <div className="flow-diagram-shell">
            <div className="flow-side">
              <span className="flow-side-label">Watch the</span>
              <span className="flow-side-serif">Match</span>
            </div>

            <div className="flow-center-stack">
              {CENTER_NODES.map((node) => (
                <div key={node.title} className="flow-node">
                  <strong>{node.title}</strong>
                  {node.sub === "live-count" ? <LiveBallCount /> : <span>{node.sub}</span>}
                </div>
              ))}
            </div>

            <div className="flow-side">
              <span className="flow-side-label lime-text">Top the</span>
              <span className="flow-side-serif lime-text">Board</span>
            </div>
          </div>

          <div className="flow-cta-box">
            <h3
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(1.35rem, 2.8vw, 1.85rem)",
                fontWeight: 700,
                letterSpacing: "-0.03em",
                margin: "0 0 18px",
              }}
            >
              we stream every ball live
            </h3>
            <button
              type="button"
              className="btn btn-lime btn-lime-rect"
              style={{ width: "100%", maxWidth: 380 }}
              onClick={onPredictClick}
            >
              Predict Next Over
            </button>
            <p
              style={{
                margin: "16px auto 0",
                fontSize: "0.84rem",
                color: "var(--text-muted)",
                maxWidth: 420,
                lineHeight: 1.5,
              }}
            >
              Not just a scoreboard — catch every boundary, wicket, live breakdown, and climb the
              leaderboard in real time.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      className="flow-section"
      aria-label="How Krikbuzz Live works"
    >
      <div className="container">
        <motion.h2
          className="flow-watermark"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6 }}
        >
          HOW IT WORKS?
        </motion.h2>

        <div className="flow-diagram-shell">
          <DesktopFlowSvg targetRef={sectionRef} />

          {/* Left Node */}
          <motion.div
            className="flow-side"
            initial={{ opacity: 0, x: -16 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.45 }}
          >
            <span className="flow-side-label">Watch the</span>
            <span className="flow-side-serif">Match</span>
          </motion.div>

          {/* Center Nodes */}
          <div className="flow-center-stack">
            {CENTER_NODES.map((node, i) => (
              <motion.div
                key={node.title}
                className="flow-node"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.4, delay: i * 0.06 }}
                whileHover={{ y: -3 }}
              >
                <strong>{node.title}</strong>
                {node.sub === "live-count" ? <LiveBallCount /> : <span>{node.sub}</span>}
              </motion.div>
            ))}
          </div>

          {/* Right Node */}
          <motion.div
            className="flow-side"
            initial={{ opacity: 0, x: 16 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.45, delay: 0.1 }}
          >
            <span className="flow-side-label lime-text">Top the</span>
            <span className="flow-side-serif lime-text">Board</span>
          </motion.div>
        </div>

        {/* Bottom CTA Glass Box */}
        <motion.div
          className="flow-cta-box"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.5 }}
        >
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(1.35rem, 2.8vw, 1.85rem)",
              fontWeight: 700,
              letterSpacing: "-0.03em",
              margin: "0 0 18px",
            }}
          >
            we stream every ball live
          </h3>
          <motion.button
            whileTap={{ scale: 0.97 }}
            className="btn btn-lime btn-lime-rect"
            style={{ width: "100%", maxWidth: 380 }}
            onClick={onPredictClick}
          >
            Predict Next Over
          </motion.button>
          <p
            style={{
              margin: "16px auto 0",
              fontSize: "0.84rem",
              color: "var(--text-muted)",
              maxWidth: 420,
              lineHeight: 1.5,
            }}
          >
            Not just a scoreboard — catch every boundary, wicket, live breakdown, and climb the
            leaderboard in real time.
          </p>
        </motion.div>
      </div>
    </section>
  );
});

export default FlowDiagram;
