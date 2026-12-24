import { Suspense, lazy, memo, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useAnimationControls } from "framer-motion";
import Lenis from "lenis";
import { MessageCircle, RefreshCw, Sparkles, Trophy, WifiOff } from "lucide-react";
import { api, buildWsUrl, getStoredToken, setStoredToken } from "./lib/api";
import { liveStore, useLiveSelector } from "./lib/liveStore";
import { useMediaQuery } from "./lib/useMediaQuery";
import type { ActiveTab, BallEvent, ChatMessage, User } from "./lib/types";
import { BackgroundEffects } from "./components/BackgroundEffects";
import { FloatingNav } from "./components/FloatingNav";
import { Hero } from "./components/Hero";
import { SpotlightCard } from "./components/SpotlightCard";
import { Scoreboard } from "./components/Scoreboard";
import { BallFeed } from "./components/BallFeed";
import { BottomNav } from "./components/BottomNav";
import { ConfettiBurst } from "./components/ConfettiBurst";
import { MatchSkeleton, Skeleton } from "./components/Skeleton";

// Lazy-load everything below the first screen & the sign-in modal
const FlowDiagram = lazy(() => import("./components/FlowDiagram"));
const PredictionsPanel = lazy(() => import("./components/PredictionsPanel"));
const LeaderboardPanel = lazy(() => import("./components/LeaderboardPanel"));
const ChatPanel = lazy(() => import("./components/ChatPanel"));
const AskPanel = lazy(() => import("./components/AskPanel"));
const AuthModal = lazy(() => import("./components/AuthModal"));

const MATCH_ID = "demo";

const PanelFallback = () => (
  <div style={{ display: "grid", gap: 8 }} aria-hidden="true">
    <Skeleton height={44} />
    <Skeleton height={44} />
  </div>
);

// Isolated banner so reconnect toggles never re-render the page
const ReconnectBanner = memo(function ReconnectBanner() {
  const reconnecting = useLiveSelector((s) => s.reconnecting);
  return (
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
  );
});

// Tiny isolated button so the Bento 1 CTA updates only itself when open over changes
const PredictOverCta = memo(function PredictOverCta({ onClick }: { onClick: () => void }) {
  const overNum = useLiveSelector(
    (s) => s.scoreboard?.openOverForPrediction ?? s.scoreboard?.currentOverNumber ?? 1
  );
  return (
    <motion.button whileTap={{ scale: 0.96 }} className="btn btn-lime btn-sm" onClick={onClick}>
      Predict Over {overNum}
    </motion.button>
  );
});

// Floating 4 / 6 / W decorative tiles — static on screens under 768px to save GPU
const FloatingBallTiles = memo(function FloatingBallTiles() {
  const isPhone = useMediaQuery("(max-width: 767px)");
  if (isPhone) {
    return (
      <div className="bento-floating-tiles" aria-hidden="true">
        <div className="floating-badge-tile tile-blue" style={{ transform: "rotate(-7deg)" }}>4</div>
        <div className="floating-badge-tile tile-purple" style={{ transform: "rotate(4deg)" }}>6</div>
        <div className="floating-badge-tile tile-red" style={{ transform: "rotate(8deg)" }}>W</div>
      </div>
    );
  }
  return (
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
  );
});

// Gate the Bento arena loading/error state cleanly inside its own subscriber
const ArenaSection = memo(function ArenaSection({
  user,
  simulating,
  onAdminSimulate,
  onRetry,
  onScrollToPredict,
  onRequireAuth,
  onPredictionPlaced,
  card3Tab,
  setCard3Tab,
}: {
  user: User | null;
  simulating: boolean;
  onAdminSimulate: (
    override?: Partial<{
      batRuns: number;
      extraType: "wide" | "noball" | "bye";
      isWicket: boolean;
      isLegal: boolean;
      extraRuns: number;
    }>
  ) => void;
  onRetry: () => void;
  onScrollToPredict: () => void;
  onRequireAuth: () => void;
  onPredictionPlaced: () => void;
  card3Tab: "board" | "chat";
  setCard3Tab: (tab: "board" | "chat") => void;
}) {
  const loading = useLiveSelector((s) => s.loading);
  const loadError = useLiveSelector((s) => s.loadError);
  const hasScoreboard = useLiveSelector((s) => s.scoreboard !== null);
  const isSmallScreen = useMediaQuery("(max-width: 767px)");

  if (loadError) {
    return (
      <div className="spotlight-card" style={{ padding: 36, textAlign: "center", marginBottom: 24 }}>
        <div className="alert alert-error" style={{ justifyContent: "center", marginBottom: 16 }}>
          {loadError}
        </div>
        <motion.button whileTap={{ scale: 0.96 }} className="btn btn-lime" onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" />
          Retry Connection
        </motion.button>
      </div>
    );
  }

  if (loading || !hasScoreboard) {
    return <MatchSkeleton />;
  }

  return (
    <>
      {/* CARD 1: Full-width Live Scoreboard + Ball-by-Ball Arena */}
      <SpotlightCard
        className="bento-hero-card"
        spotColor="rgba(229, 255, 46, 0.08)"
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="bento-hero-top">
          <div className="bento-num-row">
            <span className="bento-num" aria-hidden="true">1</span>
            <div>
              <h3 className="bento-title">Live Ball-by-Ball Arena</h3>
              <p style={{ margin: "0 0 18px", fontSize: "0.92rem", color: "var(--text-muted)", maxWidth: 460, lineHeight: 1.5 }}>
                Every delivery lands over plain WebSockets in under 1 second with rolling
                counters, exact overs math, and instant non-blocking commentary.
              </p>
              <PredictOverCta onClick={onScrollToPredict} />
            </div>
          </div>

          <FloatingBallTiles />
        </div>

        <Scoreboard
          user={user}
          onAdminSimulate={onAdminSimulate}
          simulating={simulating}
        />

        <div className="glass-soft" style={{ padding: 18 }}>
          <BallFeed />
        </div>
      </SpotlightCard>

      {/* CARDS 2, 3, 4: Signature 3-Column Bento Grid */}
      <div className="bento-grid-3">
        {/* CARD 2: Over Predictions */}
        <div id="predict-card" className="below-fold-card" style={{ scrollMarginTop: 90 }}>
          <SpotlightCard
            className="bento-sub-card-inner"
            spotColor="rgba(59, 130, 246, 0.14)"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.12 }}
            transition={{ duration: 0.45 }}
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
            <Suspense fallback={<PanelFallback />}>
              <PredictionsPanel
                matchId={MATCH_ID}
                user={user}
                onPredictionPlaced={onPredictionPlaced}
                onRequireAuth={onRequireAuth}
              />
            </Suspense>
          </SpotlightCard>
        </div>

        {/* CARD 3: Live Leaderboard & Fan Chat */}
        <div id="social-card" className="below-fold-card" style={{ scrollMarginTop: 90 }}>
          <SpotlightCard
            className="bento-sub-card-inner"
            spotColor="rgba(229, 255, 46, 0.11)"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.12 }}
            transition={{ duration: 0.45, delay: 0.06 }}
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
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                >
                  <ul className="plus-list">
                    <li>Pushed live when each over ends</li>
                    <li>Tie-broken by exact hits</li>
                  </ul>
                  <Suspense fallback={<PanelFallback />}>
                    <LeaderboardPanel currentUserId={user?.id} />
                  </Suspense>
                </motion.div>
              ) : (
                <motion.div
                  key="c3-chat"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                >
                  <ul className="plus-list">
                    <li>Rate limit: 5 msgs / 10s (429)</li>
                    <li>AI moderation (422 if abusive)</li>
                  </ul>
                  <Suspense fallback={<PanelFallback />}>
                    <ChatPanel
                      matchId={MATCH_ID}
                      user={user}
                      onRequireAuth={onRequireAuth}
                    />
                  </Suspense>
                </motion.div>
              )}
            </AnimatePresence>
          </SpotlightCard>
        </div>

        {/* CARD 4: Introducing the AI Match Studio */}
        <div id="ai-studio-card" className="below-fold-card" style={{ position: "relative", scrollMarginTop: 90 }}>
          {isSmallScreen ? (
            <span className="bento-new-pill">
              <Sparkles size={12} aria-hidden="true" />
              New
            </span>
          ) : (
            <motion.span
              className="bento-new-pill"
              animate={{ y: [0, -3, 0] }}
              transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
            >
              <Sparkles size={12} aria-hidden="true" />
              New
            </motion.span>
          )}
          <SpotlightCard
            className="bento-sub-card-inner"
            spotColor="rgba(124, 58, 237, 0.22)"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.12 }}
            transition={{ duration: 0.45, delay: 0.12 }}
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
            <Suspense fallback={<PanelFallback />}>
              <AskPanel matchId={MATCH_ID} />
            </Suspense>
          </SpotlightCard>
        </div>
      </div>
    </>
  );
});

const ArenaHeading = memo(function ArenaHeading() {
  const isPhone = useMediaQuery("(max-width: 767px)");
  if (isPhone) {
    return (
      <h2 className="bento-heading">
        Everything in this{" "}
        <span className="serif-italic lime-text" style={{ fontSize: "1.1em" }}>
          Match Centre
        </span>
      </h2>
    );
  }
  return (
    <motion.h2
      className="bento-heading"
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.5 }}
    >
      Everything in this{" "}
      <span className="serif-italic lime-text" style={{ fontSize: "1.1em" }}>
        Match Centre
      </span>
    </motion.h2>
  );
});

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authEverOpened, setAuthEverOpened] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("live");
  const [card3Tab, setCard3Tab] = useState<"board" | "chat">("board");

  // Celebration effects live in their own lightweight state — triggered AFTER ball store updates!
  const [confettiKey, setConfettiKey] = useState(0);
  const [confettiVariant, setConfettiVariant] = useState<"four" | "six" | null>(null);
  const [wicketFlashKey, setWicketFlashKey] = useState(0);
  const shakeControls = useAnimationControls();

  const lastSeqRef = useRef<number>(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());

  // Use Lenis ONLY on fine-pointer laptop/desktop screens >= 768px
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const isDesktopFine = window.matchMedia("(pointer: fine) and (min-width: 768px)").matches;
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!isDesktopFine || prefersReduced) return;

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
      liveStore.setMyPredictions(res.predictions);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    liveStore.setLoading(true);
    try {
      const [matchRes, ballsRes, lbRes, chatRes] = await Promise.all([
        api.getMatch(MATCH_ID),
        api.getBalls(MATCH_ID, 0),
        api.getLeaderboard(MATCH_ID),
        api.getChat(MATCH_ID),
      ]);

      const ordered = [...ballsRes.balls].sort((a, b) => b.seq - a.seq);
      const seen = new Set<number>();
      let maxSeq = 0;
      for (const b of ballsRes.balls) {
        seen.add(b.seq);
        if (b.seq > maxSeq) maxSeq = b.seq;
      }
      seenSeqsRef.current = seen;
      lastSeqRef.current = maxSeq;

      liveStore.setInitialData({
        scoreboard: matchRes.scoreboard,
        balls: ordered,
        summary: matchRes.latestSummary,
        leaderboard: lbRes.leaderboard,
        chatMessages: chatRes.messages,
      });

      await refreshMyPredictions();
    } catch {
      liveStore.setLoadError("Unable to load match data. Make sure the server is running.");
    }
  }, [refreshMyPredictions]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (user) void refreshMyPredictions();
    else liveStore.setMyPredictions([]);
  }, [user, refreshMyPredictions]);

  // Subscribe to initialLoaded only once to start WebSocket (App itself doesn't re-render on balls!)
  const initialLoaded = useLiveSelector((s) => s.initialLoaded);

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
        liveStore.setReconnecting(false);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);

          if (msg.type === "ball") {
            const ball = msg as BallEvent;
            if (seenSeqsRef.current.has(ball.seq)) return;
            seenSeqsRef.current.add(ball.seq);
            if (ball.seq > lastSeqRef.current) lastSeqRef.current = ball.seq;

            // Update store IMMEDIATELY — never delay live ball data for any animation!
            liveStore.prependBall(ball);
            if (!ball.scoreboard) {
              api
                .getMatch(MATCH_ID)
                .then((m) => liveStore.setScoreboard(m.scoreboard))
                .catch(() => {});
            }

            // Trigger celebration AFTER ball data is committed
            if (ball.scoreboard) {
              requestAnimationFrame(() => triggerBallEffects(ball));
            }
          } else if (msg.type === "commentary") {
            liveStore.updateBallCommentary(msg.seq, msg.commentary);
          } else if (msg.type === "leaderboard" && Array.isArray(msg.leaderboard)) {
            liveStore.setLeaderboard(msg.leaderboard);
            if (msg.lastScoredOver && getStoredToken()) {
              void refreshMyPredictions();
            }
          } else if (msg.type === "chat" && msg.message) {
            liveStore.appendChatMessage(msg.message as ChatMessage);
          } else if (msg.type === "innings_summary") {
            liveStore.setSummary({
              cycle: msg.cycle,
              innings: msg.innings,
              highlights: msg.highlights ?? [],
            });
            api
              .getMatch(MATCH_ID)
              .then((m) => liveStore.setScoreboard(m.scoreboard))
              .catch(() => {});
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (closedByEffect) return;
        if (hasConnectedOnce || attempts > 0) liveStore.setReconnecting(true);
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

  const scrollTo = useCallback((id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const jumpToArena = useCallback(() => scrollTo("arena"), [scrollTo]);
  const jumpToPredict = useCallback(() => scrollTo("predict-card"), [scrollTo]);

  const openAuth = useCallback(() => {
    setAuthEverOpened(true);
    setAuthOpen(true);
  }, []);

  const closeAuth = useCallback(() => setAuthOpen(false), []);

  const handleMobileNav = useCallback(
    (tab: ActiveTab) => {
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
    },
    [scrollTo]
  );

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  const handleAuthenticated = useCallback((token: string, loggedInUser: User) => {
    setStoredToken(token);
    setUser(loggedInUser);
  }, []);

  const handleAdminSimulate = useCallback(
    async (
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
    },
    []
  );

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
              transition={{ duration: 0.6, ease: "easeOut" }}
              aria-hidden="true"
            />
          )}
        </AnimatePresence>

        <ReconnectBanner />

        <FloatingNav
          user={user}
          onScrollTo={scrollTo}
          onOpenAuth={openAuth}
          onLogout={handleLogout}
        />

        {/* Non-keyed main container so screen shake NEVER remounts children */}
        <motion.main animate={shakeControls}>
          <Hero onJumpToArena={jumpToArena} onJumpToPredict={jumpToPredict} />

          <Suspense fallback={<div style={{ minHeight: 280 }} aria-hidden="true" />}>
            <FlowDiagram onPredictClick={jumpToPredict} />
          </Suspense>

          <section id="arena" className="bento-section" aria-label="Match centre bento grid">
            <div className="container">
              <ArenaHeading />

              <ArenaSection
                user={user}
                simulating={simulating}
                onAdminSimulate={handleAdminSimulate}
                onRetry={loadInitialData}
                onScrollToPredict={jumpToPredict}
                onRequireAuth={openAuth}
                onPredictionPlaced={refreshMyPredictions}
                card3Tab={card3Tab}
                setCard3Tab={setCard3Tab}
              />
            </div>
          </section>
        </motion.main>

        <footer className="footer">
          <div className="container">
            Krikbuzz Live · Real-Time Cricket Match Centre · WebSockets + SQLite + Gemini AI
          </div>
        </footer>

        <BottomNav activeTab={activeTab} onChange={handleMobileNav} />

        {authEverOpened && (
          <Suspense fallback={null}>
            <AuthModal
              open={authOpen}
              onClose={closeAuth}
              onAuthenticated={handleAuthenticated}
            />
          </Suspense>
        )}
      </div>
    </MotionConfig>
  );
}
