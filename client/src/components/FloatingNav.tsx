import { memo, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { LogOut, User as UserIcon } from "lucide-react";
import type { User } from "../lib/types";
import { useMediaQuery } from "../lib/useMediaQuery";

interface FloatingNavProps {
  user: User | null;
  onScrollTo: (id: string) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export const FloatingNav = memo(function FloatingNav({
  user,
  onScrollTo,
  onOpenAuth,
  onLogout,
}: FloatingNavProps) {
  const navRef = useRef<HTMLElement>(null);
  const isPhone = useMediaQuery("(max-width: 767px)");

  // Desktop only: toggle scrolled class directly on DOM (skip scroll listener on phones!)
  useEffect(() => {
    if (isPhone) return;
    let ticking = false;
    const apply = () => {
      ticking = false;
      const el = navRef.current;
      if (!el) return;
      el.classList.toggle("scrolled", window.scrollY > 36);
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(apply);
      }
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isPhone]);

  return (
    <header className="floating-nav-wrap">
      <nav ref={navRef} className="floating-nav" aria-label="Main navigation">
        <a href="#top" className="brand" aria-label="Krikbuzz Live home">
          <span className="live-dot live-dot-lime" aria-hidden="true" />
          Krikbuzz Live
        </a>

        <div className="nav-links">
          <button type="button" className="nav-link" onClick={() => onScrollTo("how-it-works")}>
            How it works
          </button>
          <button type="button" className="nav-link" onClick={() => onScrollTo("arena")}>
            Live Arena
          </button>
          <button type="button" className="nav-link" onClick={() => onScrollTo("predict-card")}>
            Predict
          </button>
          <button type="button" className="nav-link" onClick={() => onScrollTo("ai-studio-card")}>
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
                onClick={onLogout}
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
              onClick={onOpenAuth}
            >
              Join Now
            </motion.button>
          )}
        </div>
      </nav>
    </header>
  );
});
