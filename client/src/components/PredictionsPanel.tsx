import { memo, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Lock } from "lucide-react";
import type { PredictionBucket, User } from "../lib/types";
import { useLiveSelector } from "../lib/liveStore";
import { api, ApiError } from "../lib/api";

interface PredictionsPanelProps {
  matchId: string;
  user: User | null;
  onPredictionPlaced: () => void;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: "0-5", label: "0–5", hint: "Tight" },
  { value: "6-10", label: "6–10", hint: "Steady" },
  { value: "11+", label: "11+", hint: "Big over" },
];

export const PredictionsPanel = memo(function PredictionsPanel({
  matchId,
  user,
  onPredictionPlaced,
  onRequireAuth,
}: PredictionsPanelProps) {
  // Subscribe only to prediction-window primitives — never re-renders on normal balls!
  const openOver = useLiveSelector((s) => s.scoreboard?.openOverForPrediction ?? null);
  const innings = useLiveSelector((s) => s.scoreboard?.innings ?? 1);
  const cycle = useLiveSelector((s) => s.scoreboard?.cycle ?? 1);
  const myPredictions = useLiveSelector((s) => s.myPredictions);

  const [bucket, setBucket] = useState<PredictionBucket>("6-10");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const alreadyPredicted =
    openOver !== null &&
    myPredictions.some(
      (p) => p.cycle === cycle && p.innings === innings && p.over === openOver
    );

  const handleSubmit = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (openOver === null) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await api.placePrediction(matchId, innings, openOver, bucket);
      setSuccess(`Locked ${bucket} for Over ${openOver}! (+10 exact / +3 close)`);
      onPredictionPlaced();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not place prediction.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="panel-embedded" aria-label="Over predictions">
      {openOver === null ? (
        <div className="glass-soft" style={{ padding: 14, color: "var(--text-muted)", fontSize: "0.84rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600, marginBottom: 4, color: "#fff" }}>
            <Lock size={14} color="#e5ff2e" aria-hidden="true" />
            All overs started
          </div>
          Next window opens automatically on the next innings.
        </div>
      ) : (
        <>
          <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
            Next open:{" "}
            <strong style={{ color: "var(--lime)" }}>
              Inn {innings} · Over {openOver}
            </strong>{" "}
            <span style={{ color: "var(--text-dim)" }}>(C{cycle})</span>
          </div>

          <div className="bucket-grid" role="radiogroup" aria-label="Runs bucket prediction">
            {BUCKETS.map((b) => (
              <motion.button
                key={b.value}
                type="button"
                role="radio"
                aria-checked={bucket === b.value}
                whileTap={{ scale: 0.95 }}
                className={`bucket-btn ${bucket === b.value ? "selected" : ""}`}
                onClick={() => setBucket(b.value)}
                disabled={submitting || alreadyPredicted}
              >
                <span className="bucket-label" style={{ color: bucket === b.value ? "var(--lime)" : "#fff" }}>
                  {b.label}
                </span>
                <span className="bucket-sub">{b.hint}</span>
              </motion.button>
            ))}
          </div>

          {error && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: 8 }}>
              {error}
            </div>
          )}
          {success && (
            <div className="alert alert-ok" role="status" style={{ marginBottom: 8 }}>
              <CheckCircle2 size={14} aria-hidden="true" />
              {success}
            </div>
          )}

          <motion.button
            whileTap={{ scale: 0.97 }}
            className="btn btn-lime"
            style={{ width: "100%" }}
            onClick={handleSubmit}
            disabled={submitting || alreadyPredicted}
          >
            {!user
              ? "Sign in to Predict"
              : alreadyPredicted
              ? `Predicted Over ${openOver}`
              : submitting
              ? "Locking…"
              : `Lock ${bucket} for Over ${openOver}`}
          </motion.button>
        </>
      )}

      {user && myPredictions.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="stat-label" style={{ marginBottom: 6 }}>Your Picks</div>
          <div style={{ display: "grid", gap: 6 }}>
            {myPredictions.slice(0, 4).map((p) => (
              <div
                key={p.id}
                className="glass-soft"
                style={{
                  padding: "8px 11px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "0.78rem",
                }}
              >
                <span>
                  C{p.cycle} · I{p.innings} O{p.over} —{" "}
                  <strong style={{ color: "var(--lime)" }}>{p.bucket}</strong>
                </span>
                {p.status === "scored" ? (
                  <span
                    style={{
                      fontWeight: 700,
                      color:
                        p.points === 10
                          ? "var(--lime)"
                          : p.points === 3
                          ? "#60a5fa"
                          : "var(--text-dim)",
                    }}
                  >
                    +{p.points ?? 0} pts
                  </span>
                ) : (
                  <span style={{ color: "var(--text-dim)" }}>Pending</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

export default PredictionsPanel;
