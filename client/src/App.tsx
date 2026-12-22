import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useAnimationControls } from "framer-motion";
import Lenis from "lenis";
import {
  LogOut,
  MessageCircle,
  RefreshCw,
  Sparkles,
  Trophy,
  User as UserIcon,
  WifiOff,
} from "lucide-react";
import { api, buildWsUrl, getStoredToken, setStoredToken } from "./lib/api";
import type {
  ActiveTab,
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  PredictionRecord,
  ScoreboardSnapshot,
  User,
} from "./lib/types";
import { BackgroundEffects } from "./components/BackgroundEffects";
import { Hero } from "./components/Hero";
import { FlowDiagram } from "./components/FlowDiagram";
import { SpotlightCard } from "./components/SpotlightCard";
import { Scoreboard } from "./components/Scoreboard";
import { BallFeed } from "./components/BallFeed";
import { PredictionsPanel } from "./components/PredictionsPanel";
import { LeaderboardPanel } from "./components/LeaderboardPanel";
import { ChatPanel } from "./components/ChatPanel";
import { AskPanel } from "./components/AskPanel";
import { AuthModal } from "./components/AuthModal";
import { BottomNav } from "./components/BottomNav";
import { ConfettiBurst } from "./components/ConfettiBurst";
import { MatchSkeleton } from "./components/Skeleton";

const MATCH_ID = "demo";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const [scoreboard, setScoreboard] = useState<ScoreboardSnapshot | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [summary, setSummary] = useState<InningsSummary | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>("live");
  const [card3Tab, setCard3Tab] = useState<"board" | "chat">("board");

  // Celebration effects (NO remounting key on <main>!)
  const [confettiKey, setConfettiKey] = useState(0);
  const [confettiVariant, setConfettiVariant] = useState<"four" | "six" | null>(null);
  const [wicketFlashKey, setWicketFlashKey] = useState(0);
  const shakeControls = useAnimationControls();

  const lastSeqRef = useRef<number>(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());

  // Track navbar scroll state
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Lenis smooth scroll (respects prefers-reduced-motion)
  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
    });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  // Restore session
  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    api
      .me(token)
      .then((res) => setUser(res.user))
      .catch(() => setStoredToken(null));
  }, []);

  const refreshMyPredictions = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const res = await api.getMyPredictions(MATCH_ID);
      setMyPredictions(res.predictions);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [matchRes, ballsRes, lbRes, chatRes] = await Promise.all([
        api.getMatch(MATCH_ID),
        api.getBalls(MATCH_ID, 0),
        api.getLeaderboard(MATCH_ID),
        api.getChat(MATCH_ID),
      ]);

      setScoreboard(matchRes.scoreboard);
      setSummary(matchRes.latestSummary);
      setLeaderboard(lbRes.leaderboard);
      setChatMessages(chatRes.messages);

      const ordered = [...ballsRes.balls].sort((a, b) => b.seq - a.seq);
      const seen = new Set<number>();
      let maxSeq = 0;
      for (const b of ballsRes.balls) {
        seen.add(b.seq);
        if (b.seq > maxSeq) maxSeq = b.seq;
      }
      seenSeqsRef.current = seen;
      lastSeqRef.current = maxSeq;
      setBalls(ordered);

      await refreshMyPredictions();
      setInitialLoaded(true);
    } catch {
      setLoadError("Unable to load match data. Make sure the server is running.");
    } finally {
      setLoading(false);
    }
  }, [refreshMyPredictions]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (user) void refreshMyPredictions();
    else setMyPredictions([]);
  }, [user, refreshMyPredictions]);

  // WebSocket opens AFTER initial load completes so `since=<seq>` is always exact!
  useEffect(() => {
    if (!initialLoaded) return;

    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByEffect = false;
    let attempts = 0;
    let hasConnectedOnce = false;

    const triggerBallEffects = (ball: BallEvent) => {
      const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced) return;

      if (ball.isWicket) {
        setWicketFlashKey((k) => k + 1);
      } else if (ball.batRuns === 6 || ball.batRuns === 4) {
        setConfettiVariant(ball.batRuns === 6 ? "six" : "four");
        setConfettiKey((k) => k + 1);
        void shakeControls.start({
          x: [0, -6, 6, -4, 4, -2, 0],
          y: [0, 2, -2, 1, -1, 0],
          transition: { duration: 0.34, ease: "easeOut" },
        });
      }
    };

    const connect = () => {
      if (closedByEffect) return;
      const url = buildWsUrl(MATCH_ID, lastSeqRef.current);
      ws = new WebSocket(url);

      ws.onopen = () => {
        attempts = 0;
        hasConnectedOnce = true;
        setReconnecting(false);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);

          if (msg.type === "ball") {
            const ball = msg as BallEvent;
            if (seenSeqsRef.current.has(ball.seq)) return;
            seenSeqsRef.current.add(ball.seq);
            if (ball.seq > lastSeqRef.current) lastSeqRef.current = ball.seq;

            // Show incoming ball data FIRST
            setBalls((prev) => [ball, ...prev].slice(0, 120));
            if (ball.scoreboard) {
              setScoreboard(ball.scoreboard);
            } else {
              api
                .getMatch(MATCH_ID)
                .then((m) => setScoreboard(m.scoreboard))
                .catch(() => {});
            }

            // Animate AFTER data renders (only on live balls with scoreboard snapshot)
            if (ball.scoreboard) {
              requestAnimationFrame(() => triggerBallEffects(ball));
            }
          } else if (msg.type === "commentary") {
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b
              )
            );
          } else if (msg.type === "leaderboard" && Array.isArray(msg.leaderboard)) {
            setLeaderboard(msg.leaderboard);
            if (msg.lastScoredOver && getStoredToken()) {
              void refreshMyPredictions();
            }
          } else if (msg.type === "chat" && msg.message) {
            const incoming = msg.message as ChatMessage;
            setChatMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming].slice(-80)
            );
          } else if (msg.type === "innings_summary") {
            setSummary({
              cycle: msg.cycle,
              innings: msg.innings,
              highlights: msg.highlights ?? [],
            });
            api
              .getMatch(MATCH_ID)
              .then((m) => setScoreboard(m.scoreboard))
              .catch(() => {});
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (closedByEffect) return;
        if (hasConnectedOnce || attempts > 0) setReconnecting(true);
        attempts += 1;
        const delay = Math.min(5000, 600 * Math.pow(1.4, attempts));
        retryTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => ws?.close();
    };

    connect();

    return () => {
      closedByEffect = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
  }, [initialLoaded, refreshMyPredictions, shakeControls]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleMobileNav = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === "live") scrollTo("arena");
    else if (tab === "predict") scrollTo("predict-card");
    else if (tab === "board") {
      setCard3Tab("board");
      scrollTo("social-card");
    } else if (tab === "chat") {
      setCard3Tab("chat");
      scrollTo("social-card");
    } else if (tab === "ask") {
      scrollTo("ai-studio-card");
    }
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
  };

  const handleAuthenticated = (token: string, loggedInUser: User) => {
    setStoredToken(token);
    setUser(loggedInUser);
  };

  const handleAdminSimulate = async (
    override?: Partial<{
      batRuns: number;
      extraType: "wide" | "noball" | "bye";
      isWicket: boolean;
      isLegal: boolean;
      extraRuns: number;
    }>
  ) => {
    setSimulating(true);
    try {
      await api.simulateBall(MATCH_ID, override);
    } catch {
      // Handled gracefully
    } finally {
      setSimulating(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <BackgroundEffects />
        <ConfettiBurst triggerKey={confettiKey} variant={confettiVariant} />

        {/* Wicket Red Flash */}
        <AnimatePresence>
          {wicketFlashKey > 0 && (
            <motion.div
              key={wicketFlashKey}
              className="wicket-flash"
              initial={{ opacity: 0.92 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.65, ease: "easeOut" }}
              aria-hidden="true"
            />
          )}
        </AnimatePresence>

        {/* Reconnecting Banner */}
        <AnimatePresence>
          {reconnecting && (
            <motion.div
              className="reconnect-banner"
              role="status"
              aria-live="assertive"
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
            >
              <WifiOff size={14} aria-hidden="true" />
              Reconnecting to live feed…
            </motion.div>
          )}
        </AnimatePresence>

        {/* Floating Dark Pill Navbar (Tharun Speaks / Apple Keynote Style) */}
        <header className="floating-nav-wrap">
          <nav className={`floating-nav ${scrolled ? "scrolled" : ""}`} aria-label="Main navigation">
            <a href="#top" className="brand" aria-label="Krikbuzz Live home">
              <span className="live-dot live-dot-lime" aria-hidden="true" />
              Krikbuzz Live
            </a>

            <div className="nav-links">
              <button type="button" className="nav-link" onClick={() => scrollTo("how-it-works")}>
                How it works
              </button>
              <button type="button" className="nav-link" onClick={() => scrollTo("arena")}>
                Live Arena
              </button>
              <button type="button" className="nav-link" onClick={() => scrollTo("predict-card")}>
                Predict
              </button>
              <button type="button" className="nav-link" onClick={() => scrollTo("ai-studio-card")}>
                AI Studio
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {user ? (
                <>
                  <span
                    className="desktop-only"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: "0.8rem",
                      color: "var(--text-muted)",
                      paddingRight: 4,
                    }}
                  >
                    <UserIcon size={13} color="#e5ff2e" aria-hidden="true" />
                    {user.name}
                  </span>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    className="btn btn-glass btn-sm"
                    onClick={handleLogout}
                    aria-label="Log out"
                  >
                    <LogOut size={13} aria-hidden="true" />
                    <span className="desktop-only">Log Out</span>
                  </motion.button>
                </>
              ) : (
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  className="btn btn-lime btn-sm"
                  onClick={() => setAuthOpen(true)}
                >
                  Join Now
                </motion.button>
              )}
            </div>
          </nav>
        </header>

        {/* Non-keyed main container so screen shake NEVER remounts children! */}
        <motion.main animate={shakeControls}>
          <Hero
            scoreboard={scoreboard}
            balls={balls}
            onJumpToArena={() => scrollTo("arena")}
            onJumpToPredict={() => scrollTo("predict-card")}
          />

          <FlowDiagram
            totalBalls={scoreboard?.lastSeq ?? balls.length}
            onPredictClick={() => scrollTo("predict-card")}
          />

          {/* Numbered Bento Grid (1, 2, 3, 4 — exact inspired architecture!) */}
          <section id="arena" className="bento-section" aria-label="Match centre bento grid">
            <div className="container">
              <motion.h2
                className="bento-heading"
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.55 }}
              >
                Everything in this{" "}
                <span className="serif-italic lime-text" style={{ fontSize: "1.1em" }}>
                  Match Centre
                </span>
              </motion.h2>

              {loadError ? (
                <div className="spotlight-card" style={{ padding: 36, textAlign: "center", marginBottom: 24 }}>
                  <div className="alert alert-error" style={{ justifyContent: "center", marginBottom: 16 }}>
                    {loadError}
                  </div>
                  <motion.button whileTap={{ scale: 0.96 }} className="btn btn-lime" onClick={loadInitialData}>
                    <RefreshCw size={15} aria-hidden="true" />
                    Retry Connection
                  </motion.button>
                </div>
              ) : loading || !scoreboard ? (
                <MatchSkeleton />
              ) : (
                <>
                  {/* CARD 1: Full-width Live Scoreboard + Ball-by-Ball Arena */}
                  <SpotlightCard
                    className="bento-hero-card"
                    spotColor="rgba(229, 255, 46, 0.08)"
                    initial={{ opacity: 0, y: 26 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.12 }}
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="bento-hero-top">
                      <div className="bento-num-row">
                        <span className="bento-num" aria-hidden="true">1</span>
                        <div>
                          <h3 className="bento-title">Live Ball-by-Ball Arena</h3>
                          <p style={{ margin: "0 0 18px", fontSize: "0.92rem", color: "var(--text-muted)", maxWidth: 460, lineHeight: 1.5 }}>
                            Every delivery lands over plain WebSockets in under 1 second with rolling
                            counters, exact overs math, and instant non-blocking AI commentary.
                          </p>
                          <motion.button
                            whileTap={{ scale: 0.96 }}
                            className="btn btn-lime btn-sm"
                            onClick={() => scrollTo("predict-card")}
                          >
                            Predict Over {scoreboard.openOverForPrediction ?? scoreboard.currentOverNumber}
                          </motion.button>
                        </div>
                      </div>

                      {/* Antigravity Floating Ball Tiles (4 / 6 / W like Ae / Pr / DaVinci!) */}
                      <div className="bento-floating-tiles" aria-hidden="true">
                        <motion.div
                          className="floating-badge-tile tile-blue"
                          animate={{ y: [0, -8, 0], rotate: [-8, -5, -8] }}
                          transition={{ duration: 4.4, repeat: Infinity, ease: "easeInOut" }}
                        >
                          4
                        </motion.div>
                        <motion.div
                          className="floating-badge-tile tile-purple"
                          animate={{ y: [0, 7, 0], rotate: [3, 6, 3] }}
                          transition={{ duration: 5.1, repeat: Infinity, ease: "easeInOut" }}
                        >
                          6
                        </motion.div>
                        <motion.div
                          className="floating-badge-tile tile-red"
                          animate={{ y: [0, -6, 0], rotate: [9, 6, 9] }}
                          transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
                        >
                          W
                        </motion.div>
                      </div>
                    </div>

                    <Scoreboard
                      scoreboard={scoreboard}
                      summary={summary}
                      user={user}
                      onAdminSimulate={handleAdminSimulate}
                      simulating={simulating}
                    />

                    <div className="glass-soft" style={{ padding: 18 }}>
                      <BallFeed balls={balls} loading={loading} />
                    </div>
                  </SpotlightCard>

                  {/* CARDS 2, 3, 4: Signature 3-Column Bento Grid */}
                  <div className="bento-grid-3">
                    {/* CARD 2: Over Predictions */}
                    <div id="predict-card" style={{ scrollMarginTop: 90 }}>
                      <SpotlightCard
                        className="bento-sub-card-inner"
                        spotColor="rgba(59, 130, 246, 0.14)"
                        initial={{ opacity: 0, y: 24 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{ duration: 0.5 }}
                      >
                        <div className="bento-num-row" style={{ marginBottom: 14 }}>
                          <span className="bento-num" aria-hidden="true">2</span>
                          <h3 className="bento-title-sm">Over Predictions</h3>
                        </div>
                        <ul className="plus-list">
                          <li>10 pts exact bucket · 3 pts close</li>
                          <li>Auto-locks when the over begins</li>
                          <li>Unique pick per fan &amp; cycle</li>
                        </ul>
                        <PredictionsPanel
                          matchId={MATCH_ID}
                          scoreboard={scoreboard}
                          user={user}
                          myPredictions={myPredictions}
                          onPredictionPlaced={refreshMyPredictions}
                          onRequireAuth={() => setAuthOpen(true)}
                        />
                      </SpotlightCard>
                    </div>

                    {/* CARD 3: Live Leaderboard & Fan Chat */}
                    <div id="social-card" style={{ scrollMarginTop: 90 }}>
                      <SpotlightCard
                        className="bento-sub-card-inner"
                        spotColor="rgba(229, 255, 46, 0.11)"
                        initial={{ opacity: 0, y: 24 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{ duration: 0.5, delay: 0.08 }}
                      >
                        <div className="bento-num-row" style={{ marginBottom: 14 }}>
                          <span className="bento-num" aria-hidden="true">3</span>
                          <h3 className="bento-title-sm">Ranks &amp; Fan Chat</h3>
                        </div>

                        <div className="mini-tabs" role="tablist" aria-label="Leaderboard or chat">
                          <button
                            type="button"
                            role="tab"
                            className="tab-btn"
                            aria-selected={card3Tab === "board"}
                            onClick={() => setCard3Tab("board")}
                          >
                            {card3Tab === "board" && (
                              <motion.span layoutId="card3Pill" className="tab-underline" transition={{ type: "spring", stiffness: 420, damping: 32 }} />
                            )}
                            <Trophy size={13} aria-hidden="true" />
                            Ranks
                          </button>
                          <button
                            type="button"
                            role="tab"
                            className="tab-btn"
                            aria-selected={card3Tab === "chat"}
                            onClick={() => setCard3Tab("chat")}
                          >
                            {card3Tab === "chat" && (
                              <motion.span layoutId="card3Pill" className="tab-underline" transition={{ type: "spring", stiffness: 420, damping: 32 }} />
                            )}
                            <MessageCircle size={13} aria-hidden="true" />
                            Chat
                          </button>
                        </div>

                        <AnimatePresence mode="wait">
                          {card3Tab === "board" ? (
                            <motion.div
                              key="c3-board"
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.18 }}
                            >
                              <ul className="plus-list">
                                <li>Pushed live when each over ends</li>
                                <li>Tie-broken by exact hits</li>
                              </ul>
                              <LeaderboardPanel
                                entries={leaderboard}
                                loading={loading}
                                currentUserId={user?.id}
                              />
                            </motion.div>
                          ) : (
                            <motion.div
                              key="c3-chat"
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.18 }}
                            >
                              <ul className="plus-list">
                                <li>Rate limit: 5 msgs / 10s (429)</li>
                                <li>AI moderation (422 if abusive)</li>
                              </ul>
                              <ChatPanel
                                matchId={MATCH_ID}
                                messages={chatMessages}
                                user={user}
                                onRequireAuth={() => setAuthOpen(true)}
                                onMessageSent={(msg) =>
                                  setChatMessages((prev) =>
                                    prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
                                  )
                                }
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </SpotlightCard>
                    </div>

                    {/* CARD 4: Introducing the AI Match Studio (with floating purple New badge!) */}
                    <div id="ai-studio-card" style={{ position: "relative", scrollMarginTop: 90 }}>
                      <motion.span
                        className="bento-new-pill"
                        animate={{ y: [0, -3, 0] }}
                        transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                      >
                        <Sparkles size={12} aria-hidden="true" />
                        New
                      </motion.span>
                      <SpotlightCard
                        className="bento-sub-card-inner"
                        spotColor="rgba(124, 58, 237, 0.22)"
                        initial={{ opacity: 0, y: 24 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{ duration: 0.5, delay: 0.16 }}
                        style={{
                          background:
                            "radial-gradient(circle at 70% 92%, rgba(79,70,229,0.22), transparent 55%), linear-gradient(180deg, rgba(16,17,24,0.96), rgba(9,10,14,0.98))",
                        }}
                      >
                        <div className="bento-num-row" style={{ marginBottom: 12 }}>
                          <span className="bento-num" aria-hidden="true">4</span>
                          <div>
                            <div style={{ fontSize: "0.84rem", color: "var(--text-muted)", fontWeight: 500 }}>
                              Introducing the
                            </div>
                            <h3 className="bento-title-sm serif-italic" style={{ fontSize: "1.65rem", marginTop: -2 }}>
                              AI Match Studio
                            </h3>
                          </div>
                        </div>
                        <p style={{ margin: "0 0 14px", fontSize: "0.84rem", color: "var(--text-muted)", lineHeight: 1.5 }}>
                          Ask anything about live stats. Facts are queried straight from SQLite so
                          the AI never invents a single number.
                        </p>
                        <AskPanel matchId={MATCH_ID} />
                      </SpotlightCard>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>
        </motion.main>

        <footer className="footer">
          <div className="container">
            Krikbuzz Live · Real-Time Cricket Match Centre · WebSockets + SQLite + Gemini AI
          </div>
        </footer>

        <BottomNav activeTab={activeTab} onChange={handleMobileNav} />

        <AuthModal
          open={authOpen}
          onClose={() => setAuthOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      </div>
    </MotionConfig>
  );
}
