import { memo, useEffect, useRef, type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { useMediaQuery } from "../lib/useMediaQuery";

interface SpotlightCardProps extends HTMLMotionProps<"div"> {
  children: ReactNode;
  spotColor?: string;
}

export const SpotlightCard = memo(function SpotlightCard({
  children,
  className = "",
  spotColor = "rgba(229, 255, 46, 0.085)",
  style,
  initial,
  whileInView,
  viewport,
  transition,
  ...rest
}: SpotlightCardProps) {
  const isPhone = useMediaQuery("(max-width: 767px)");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isPhone) return;
    const el = ref.current;
    if (!el) return;
    el.classList.add("css-fade-in");
    if (typeof IntersectionObserver === "undefined") {
      el.classList.add("is-visible");
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          el.classList.add("is-visible");
          obs.disconnect();
        }
      },
      { threshold: 0.01, rootMargin: "40px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [isPhone]);

  // Phones (< 768px): plain div + lightweight CSS fade-in (no Framer Motion scroll observer!)
  if (isPhone) {
    return (
      <div
        ref={ref}
        className={`spotlight-card ${className}`}
        style={style as React.CSSProperties}
      >
        {children}
      </div>
    );
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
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
      initial={initial}
      whileInView={whileInView}
      viewport={viewport}
      transition={transition}
      {...rest}
    >
      {children}
    </motion.div>
  );
});
