import { useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface ConfettiBurstProps {
  triggerKey: number;
  variant: "four" | "six" | null;
}

const COLORS_FOUR = ["#3b82f6", "#38bdf8", "#e5ff2e", "#ffffff", "#60a5fa"];
const COLORS_SIX = ["#e5ff2e", "#a855f7", "#38bdf8", "#ffffff", "#c084fc", "#facc15"];

export function ConfettiBurst({ triggerKey, variant }: ConfettiBurstProps) {
  const particles = useMemo(() => {
    if (!variant || triggerKey === 0) return [];
    const palette = variant === "six" ? COLORS_SIX : COLORS_FOUR;
    const count = variant === "six" ? 40 : 26;
    return Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const dist = (variant === "six" ? 260 : 190) + Math.random() * 140;
      return {
        id: `${triggerKey}-${i}`,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist - 60,
        rotate: (Math.random() - 0.5) * 540,
        color: palette[i % palette.length],
        size: 6 + Math.random() * 7,
        isRound: i % 3 === 0,
      };
    });
  }, [triggerKey, variant]);

  return (
    <div className="confetti-layer" aria-hidden="true">
      <AnimatePresence>
        {particles.map((p) => (
          <motion.span
            key={p.id}
            initial={{
              position: "absolute",
              left: "50%",
              top: "38%",
              width: p.size,
              height: p.isRound ? p.size : p.size * 0.5,
              borderRadius: p.isRound ? "999px" : "2px",
              background: p.color,
              opacity: 1,
              x: 0,
              y: 0,
              scale: 1,
              rotate: 0,
            }}
            animate={{
              x: p.x,
              y: p.y + 180,
              opacity: 0,
              scale: 0.4,
              rotate: p.rotate,
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.05, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}
