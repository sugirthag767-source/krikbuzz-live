import { memo, useRef, type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";

interface SpotlightCardProps extends HTMLMotionProps<"div"> {
  children: ReactNode;
  spotColor?: string;
}

export const SpotlightCard = memo(function SpotlightCard({
  children,
  className = "",
  spotColor = "rgba(229, 255, 46, 0.085)",
  style,
  ...rest
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only update spotlight coordinates on mouse devices — skip on touch
    if (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMouseMove}
      className={`spotlight-card ${className}`}
      style={{ ["--spot-color" as string]: spotColor, ...style }}
      {...rest}
    >
      {children}
    </motion.div>
  );
});
