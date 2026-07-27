"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  RectangleStackIcon,
  ShoppingBagIcon,
  PhotoIcon,
  PaintBrushIcon,
  ClipboardDocumentListIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  MoonIcon,
  SunIcon,
  Cog6ToothIcon,
  BookOpenIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useTheme } from "@/contexts/ThemeContext";
import SidebarButton from "./SidebarButton";

// Icon-over-thin-label row shape shared by the nav buttons — reused for the
// Settings / Docs route links so they sit flush with the rest of the rail.
const RAIL_ROW = "relative flex flex-col items-center gap-1 w-full rounded-md px-0.5 py-1.5 text-sm text-slate transition-colors hover:text-ink";
const RAIL_LABEL = "w-full text-center text-[10px] font-light leading-tight tracking-tight whitespace-nowrap";

// `alwaysVisible` items stay pinned. Everything below the divider only appears
// once the menu is expanded — the chevron pulls the extra rows down/up.
const MENU_ITEMS = [
  { id: "campaigns", icon: RectangleStackIcon, label: "Ads", alwaysVisible: true },
  { id: "plan", icon: ClipboardDocumentListIcon, label: "Plans", alwaysVisible: true },
  { id: "assets", icon: PhotoIcon, label: "Assets", alwaysVisible: true },
  { id: "products", icon: ShoppingBagIcon, label: "Products" },
  { id: "brandkit", icon: PaintBrushIcon, label: "Brand Kit" },
];

const EASE = [0.4, 0, 0.2, 1];
const DURATION = 0.24;

// Appearance toggle — same vertical icon-over-label shape as the nav buttons.
// The icon + label state the current theme; clicking flips it.
function ThemeToggleButton({ isDark, mounted, onToggle }) {
  const on = mounted && isDark;
  const Icon = on ? MoonIcon : SunIcon;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Toggle dark mode"
      onClick={onToggle}
      className="relative flex flex-col items-center gap-1 w-full rounded-md px-0.5 py-1.5 text-sm text-slate transition-colors hover:text-ink"
    >
      <Icon className="w-5 h-5 shrink-0" />
      <span className="w-full text-center text-[10px] font-light leading-tight tracking-tight whitespace-nowrap">
        {on ? "Dark" : "Light"}
      </span>
    </button>
  );
}

export default function AppSidebar() {
  const { activePanel, openPanel, closePanel, isMenuExpanded, toggleMenu } = useWorkspace();
  const { isDark, toggle: toggleTheme, mounted } = useTheme();

  const handlePanelClick = (panelId) => {
    if (activePanel === panelId) closePanel();
    else openPanel(panelId);
  };

  return (
    // min-h-0 (not shrink-0) lets the card shrink within the left column's full
    // height, so an expanded menu caps at the viewport instead of running off the
    // bottom. z-[70] keeps the expanded card above the feedback widget (z-60).
    <nav className="w-full min-h-0 flex flex-col bg-paper border border-slate/20 rounded-xl shadow-sm overflow-hidden relative z-[70]">
      {/* Scrollable item area — scrolls internally once the menu is taller than
          the space left below the New/History card. */}
      <div className="flex-1 min-h-0 overflow-y-auto py-1.5 px-1.5 [scrollbar-width:thin]">
        <div className="flex flex-col gap-0.5">
          {/* Pinned items — always visible. */}
          {MENU_ITEMS.filter((item) => item.alwaysVisible).map((item) => (
            <SidebarButton
              key={item.id}
              icon={item.icon}
              label={item.label}
              active={activePanel === item.id}
              onClick={() => handlePanelClick(item.id)}
            />
          ))}

          {/* Expanded-only rows — pulled down by the chevron. The block animates
              its own height so the rows grow/collapse in place; the rail width
              never changes. */}
          <AnimatePresence initial={false}>
            {isMenuExpanded && (
              <motion.div
                key="expanded-rows"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: DURATION, ease: EASE }}
                className="flex flex-col gap-0.5 overflow-hidden"
              >
                <hr className="border-slate/15 my-1.5 mx-2" />
                {MENU_ITEMS.filter((item) => !item.alwaysVisible && !item.divider).map((item) => (
                  <SidebarButton
                    key={item.id}
                    icon={item.icon}
                    label={item.label}
                    active={activePanel === item.id}
                    onClick={() => handlePanelClick(item.id)}
                  />
                ))}
                <ThemeToggleButton isDark={isDark} mounted={mounted} onToggle={toggleTheme} />

                {/* Settings (a panel on the home surface) + Docs (a route). Live
                    under "More" alongside the other expanded rows. */}
                <hr className="border-slate/15 my-1.5 mx-2" />
                <SidebarButton
                  icon={Cog6ToothIcon}
                  label="Settings"
                  active={activePanel === "settings"}
                  onClick={() => handlePanelClick("settings")}
                />
                <Link href="/documentation" prefetch className={RAIL_ROW}>
                  <BookOpenIcon className="w-5 h-5 shrink-0" />
                  <span className={RAIL_LABEL}>Docs</span>
                </Link>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Sticky footer — More/Less stays reachable without scrolling the list. */}
      <div className="shrink-0 border-t border-slate/15 px-1.5 py-1.5">
        <SidebarButton
          icon={isMenuExpanded ? ChevronUpIcon : ChevronDownIcon}
          label={isMenuExpanded ? "Less" : "More"}
          onClick={toggleMenu}
        />
      </div>
    </nav>
  );
}
