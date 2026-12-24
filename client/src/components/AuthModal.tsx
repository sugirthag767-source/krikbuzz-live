import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import type { User } from "../lib/types";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: User) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res =
        mode === "signup"
          ? await api.signup(email, password, name)
          : await api.login(email, password);
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <motion.div
            className="modal-card"
            initial={{ opacity: 0, scale: 0.93, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
              <h2 id="auth-modal-title" style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: "1.35rem" }}>
                {mode === "signup" ? "Join Krikbuzz Live" : "Welcome back"}
              </h2>
              <button
                type="button"
                className="btn btn-glass btn-sm"
                onClick={onClose}
                aria-label="Close sign in dialog"
                style={{ padding: 8 }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="mini-tabs" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", width: "100%", marginBottom: 18 }}>
              {(["signup", "login"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={mode === m}
                  onClick={() => {
                    setMode(m);
                    setError(null);
                  }}
                  style={{ justifyContent: "center" }}
                >
                  {mode === m && (
                    <motion.span
                      layoutId="authModePill"
                      className="tab-underline"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    />
                  )}
                  {m === "signup" ? "Sign Up" : "Log In"}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} style={{ display: "grid", gap: 12 }}>
              {mode === "signup" && (
                <div>
                  <label htmlFor="auth-name" style={{ fontSize: "0.78rem", color: "var(--text-muted)", display: "block", marginBottom: 5 }}>
                    Display name
                  </label>
                  <input
                    id="auth-name"
                    className="input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Virat Fan"
                    required
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" style={{ fontSize: "0.78rem", color: "var(--text-muted)", display: "block", marginBottom: 5 }}>
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>

              <div>
                <label htmlFor="auth-password" style={{ fontSize: "0.78rem", color: "var(--text-muted)", display: "block", marginBottom: 5 }}>
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
                  minLength={mode === "signup" ? 6 : 1}
                  required
                />
              </div>

              {error && (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              )}

              <motion.button
                whileTap={{ scale: 0.97 }}
                type="submit"
                className="btn btn-lime"
                disabled={submitting}
                style={{ marginTop: 6, width: "100%" }}
              >
                {submitting
                  ? "Please wait…"
                  : mode === "signup"
                  ? "Create Fan Account"
                  : "Log In"}
              </motion.button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default AuthModal;
