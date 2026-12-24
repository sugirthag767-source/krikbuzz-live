import { memo, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Send } from "lucide-react";
import type { User } from "../lib/types";
import { liveStore, useLiveSelector } from "../lib/liveStore";
import { api, ApiError } from "../lib/api";

interface ChatPanelProps {
  matchId: string;
  user: User | null;
  onRequireAuth: () => void;
}

function formatTime(raw: string): string {
  try {
    const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
    const d = new Date(normalized.endsWith("Z") ? normalized : `${normalized}Z`);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export const ChatPanel = memo(function ChatPanel({
  matchId,
  user,
  onRequireAuth,
}: ChatPanelProps) {
  const messages = useLiveSelector((s) => s.chatMessages);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Scroll ONLY the chat list container — never hijack the main window scroll!
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError(null);
    try {
      const res = await api.sendChat(matchId, trimmed);
      setText("");
      liveStore.appendChatMessage(res.message);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError("Slow down! Limit is 5 messages every 10 seconds.");
        } else if (err.status === 422) {
          setError(err.message || "Message blocked by moderation.");
        } else {
          setError(err.message);
        }
      } else {
        setError("Could not send message.");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="panel-embedded" aria-label="Live fan chat">
      <div className="chat-list" ref={listRef} role="log" aria-live="polite" aria-label="Chat messages">
        {messages.length === 0 ? (
          <div style={{ padding: 20, textAlign: "center", fontSize: "0.84rem", color: "var(--text-dim)" }}>
            Be the first fan to drop a cheer!
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.userId === user?.id;
            return (
              <div key={m.id} className={`chat-bubble ${mine ? "mine" : ""}`}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "0.73rem",
                    marginBottom: 2,
                  }}
                >
                  <strong style={{ color: mine ? "var(--lime)" : "#60a5fa" }}>{m.userName}</strong>
                  <span style={{ color: "var(--text-dim)" }}>{formatTime(m.createdAt)}</span>
                </div>
                <div style={{ fontSize: "0.86rem", lineHeight: 1.4, wordBreak: "break-word" }}>
                  {m.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 8 }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", gap: 8 }}>
        <label htmlFor="chat-input" className="sr-only">
          Send a chat message
        </label>
        <input
          id="chat-input"
          className="input"
          placeholder={user ? "Say something epic…" : "Sign in to chat…"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={400}
          disabled={sending}
        />
        <motion.button
          whileTap={{ scale: 0.94 }}
          type="submit"
          className="btn btn-lime"
          disabled={sending || (Boolean(user) && !text.trim())}
          aria-label="Send message"
          style={{ padding: "0 15px", borderRadius: 12 }}
        >
          <Send size={15} aria-hidden="true" />
        </motion.button>
      </form>
    </div>
  );
});

export default ChatPanel;
