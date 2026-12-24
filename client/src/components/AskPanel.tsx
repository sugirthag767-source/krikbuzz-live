import { memo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { api, ApiError } from "../lib/api";

interface AskPanelProps {
  matchId: string;
}

const SUGGESTIONS = [
  "Top scorer?",
  "Run rate?",
  "Wickets fallen?",
  "Extras?",
];

export const AskPanel = memo(function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [lastQ, setLastQ] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setLastQ(trimmed);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setAnswer(res.answer);
      setQuestion("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach match assistant.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="panel-embedded" aria-label="Ask the match AI assistant">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {SUGGESTIONS.map((s) => (
          <motion.button
            key={s}
            type="button"
            whileTap={{ scale: 0.95 }}
            className="btn btn-glass btn-sm"
            style={{ fontSize: "0.74rem", padding: "5px 11px" }}
            disabled={loading}
            onClick={() => ask(s)}
          >
            {s}
          </motion.button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        style={{ display: "flex", gap: 8, marginBottom: 10 }}
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-input"
          className="input"
          placeholder="Ask score, wickets, top batter…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={loading}
        />
        <motion.button
          whileTap={{ scale: 0.94 }}
          type="submit"
          className="btn btn-lime"
          disabled={loading || !question.trim()}
          aria-label="Ask question"
          style={{ padding: "0 14px", borderRadius: 12 }}
        >
          <ArrowRight size={16} aria-hidden="true" />
        </motion.button>
      </form>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {loading && (
        <div className="skeleton" style={{ height: 58 }} aria-label="Loading answer" />
      )}

      {!loading && answer && (
        <motion.div
          key={answer}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-soft"
          style={{
            padding: 12,
            borderColor: "rgba(124,58,237,0.45)",
            background: "linear-gradient(135deg, rgba(124,58,237,0.14), rgba(37,99,235,0.1))",
          }}
        >
          {lastQ && (
            <div style={{ fontSize: "0.72rem", color: "#d8b4fe", marginBottom: 4, fontWeight: 600 }}>
              Q: {lastQ}
            </div>
          )}
          <div style={{ fontSize: "0.86rem", lineHeight: 1.46 }}>{answer}</div>
        </motion.div>
      )}
    </div>
  );
});

export default AskPanel;
