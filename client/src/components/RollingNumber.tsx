import { memo } from "react";
import { AnimatePresence, motion } from "framer-motion";

interface RollingNumberProps {
  value: number | string;
  className?: string;
}

export const RollingNumber = memo(function RollingNumber({ value, className }: RollingNumberProps) {
  const str = String(value);
  return (
    <span className={`rolling-num ${className ?? ""}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={str}
          initial={{ y: "65%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={{ y: "-65%", opacity: 0 }}
          transition={{ type: "spring", stiffness: 360, damping: 28, mass: 0.7 }}
          style={{ display: "inline-block" }}
        >
          {str}
        </motion.span>
      </AnimatePresence>
    </span>
  );
});
