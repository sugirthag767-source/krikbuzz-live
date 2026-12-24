import { memo } from "react";
import { motion } from "framer-motion";
import { MessageCircle, Radio, Sparkles, Target, Trophy } from "lucide-react";
import type { ActiveTab } from "../lib/types";

interface BottomNavProps {
  activeTab: ActiveTab;
  onChange: (tab: ActiveTab) => void;
}

const ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof Radio }> = [
  { id: "live", label: "Live", icon: Radio },
  { id: "predict", label: "Predict", icon: Target },
  { id: "board", label: "Ranks", icon: Trophy },
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "ask", label: "Ask AI", icon: Sparkles },
];

export const BottomNav = memo(function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary mobile navigation">
      <div className="bottom-nav-grid" role="tablist">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className="bottom-nav-btn"
              onClick={() => onChange(item.id)}
            >
              {active && (
                <motion.span
                  layoutId="bottomNavPill"
                  className="bottom-nav-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
              <Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
