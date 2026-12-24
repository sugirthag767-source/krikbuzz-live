import { memo } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { useMediaQuery } from "../lib/useMediaQuery";

const STREAKS = [
  { top: "10%", left: "6%", width: 90, dur: "11s", delay: "0s" },
  { top: "22%", left: "78%", width: 110, dur: "13s", delay: "2s" },
  { top: "16%", left: "44%", width: 70, dur: "9s", delay: "4s" },
  { top: "38%", left: "14%", width: 80, dur: "12s", delay: "1.5s" },
  { top: "54%", left: "82%", width: 95, dur: "10s", delay: "3s" },
  { top: "68%", left: "28%", width: 65, dur: "14s", delay: "5s" },
];

const DesktopParallaxOrbs = memo(function DesktopParallaxOrbs() {
  const { scrollY } = useScroll();
  const horizonY = useTransform(scrollY, [0, 900], [0, -110]);
  const limeY = useTransform(scrollY, [0, 1400], [0, 120]);
  const blueY = useTransform(scrollY, [0, 1400], [0, -90]);

  return (
    <>
      <div className="dot-matrix" />
      <motion.div className="ambient-horizon" style={{ y: horizonY }} />
      <motion.div className="ambient-lime-whisper" style={{ y: limeY }} />
      <motion.div className="ambient-blue-whisper" style={{ y: blueY }} />
      <div className="star-field">
        {STREAKS.map((s, idx) => (
          <span
            key={idx}
            className="star-streak"
            style={{
              top: s.top,
              left: s.left,
              width: s.width,
              ["--dur" as string]: s.dur,
              ["--delay" as string]: s.delay,
            }}
          />
        ))}
      </div>
    </>
  );
});

export const BackgroundEffects = memo(function BackgroundEffects() {
  const isPhone = useMediaQuery("(max-width: 767px)");
  const prefersReduced = useMediaQuery("(prefers-reduced-motion: reduce)");

  // Phones (< 768px): single ultra-cheap CSS layer — zero parallax, zero extra composited orbs!
  if (isPhone) {
    return <div className="ambient-bg ambient-bg-mobile" aria-hidden="true" />;
  }

  return (
    <div className="ambient-bg" aria-hidden="true">
      {prefersReduced ? (
        <>
          <div className="dot-matrix" />
          <div className="ambient-horizon" />
          <div className="ambient-lime-whisper" />
          <div className="ambient-blue-whisper" />
        </>
      ) : (
        <DesktopParallaxOrbs />
      )}
    </div>
  );
});
