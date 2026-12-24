import { memo } from "react";
import type { BallEvent } from "../lib/types";

interface BallChipProps {
  ball: Pick<BallEvent, "isWicket" | "extraType" | "batRuns" | "chip">;
  size?: "sm" | "md";
}

export const BallChip = memo(function BallChip({ ball, size = "md" }: BallChipProps) {
  let colorClass = "chip-run";
  if (ball.isWicket) {
    colorClass = "chip-w";
  } else if (ball.extraType === "wide" || ball.extraType === "noball" || ball.extraType === "bye") {
    colorClass = "chip-extra";
  } else if (ball.batRuns === 6) {
    colorClass = "chip-6";
  } else if (ball.batRuns === 4) {
    colorClass = "chip-4";
  } else if (ball.batRuns === 0) {
    colorClass = "chip-0";
  }

  return (
    <span
      className={`ball-chip ${size === "sm" ? "ball-chip-sm" : ""} ${colorClass}`}
      aria-label={
        ball.isWicket
          ? "Wicket"
          : ball.extraType
          ? `${ball.extraType} ${ball.chip}`
          : `${ball.batRuns} runs`
      }
    >
      {ball.chip}
    </span>
  );
});
