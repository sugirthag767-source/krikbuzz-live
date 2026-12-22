import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";

interface FlowDiagramProps {
  onPredictClick: () => void;
  totalBalls: number;
}

export function FlowDiagram({ onPredictClick, totalBalls }: FlowDiagramProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start 85%", "center 48%"],
  });

  const leftPathLength = useTransform(scrollYProgress, [0, 0.55], [0, 1]);
  const rightPathLength = useTransform(scrollYProgress, [0.42, 1], [0, 1]);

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
          transition={{ duration: 0.65 }}
        >
          HOW IT WORKS?
        </motion.h2>

        <div className="flow-diagram-shell">
          {/* Scroll-drawn Bezier Flow SVG */}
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

          {/* Left Node */}
          <motion.div
            className="flow-side"
            initial={{ opacity: 0, x: -18 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
          >
            <span className="flow-side-label">Watch the</span>
            <span className="flow-side-serif">Match</span>
          </motion.div>

          {/* Center Nodes */}
          <div className="flow-center-stack">
            {[
              { title: "Live Ball Feed", sub: `${totalBalls || 0} balls synced via WS` },
              { title: "AI Commentary", sub: "Non-blocking per-ball line" },
              { title: "Predict Next Over", sub: "10 pts exact · 3 pts close" },
            ].map((node, i) => (
              <motion.div
                key={node.title}
                className="flow-node"
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.45, delay: i * 0.08 }}
                whileHover={{ y: -3, borderColor: "rgba(229,255,46,0.45)" }}
              >
                <strong>{node.title}</strong>
                <span>{node.sub}</span>
              </motion.div>
            ))}
          </div>

          {/* Right Node */}
          <motion.div
            className="flow-side"
            initial={{ opacity: 0, x: 18 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5, delay: 0.12 }}
          >
            <span className="flow-side-label lime-text">Top the</span>
            <span className="flow-side-serif lime-text">Board</span>
          </motion.div>
        </div>

        {/* Bottom CTA Glass Box (exact match to Screenshot 1!) */}
        <motion.div
          className="flow-cta-box"
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.55 }}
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
            Not just a scoreboard — catch every boundary, wicket, AI breakdown, and climb the live
            leaderboard in real time.
          </p>
        </motion.div>
      </div>
    </section>
  );
}
