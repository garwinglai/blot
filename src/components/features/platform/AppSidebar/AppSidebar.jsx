"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  RectangleStackIcon,
  MagnifyingGlassIcon,
  ShoppingBagIcon,
  PhotoIcon,
  PaintBrushIcon,
  ClipboardDocumentListIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  MoonIcon,
  SunIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useTheme } from "@/contexts/ThemeContext";
import SidebarButton from "./SidebarButton";

// `alwaysVisible` items stay pinned. Everything below the divider only appears
// once the menu is expanded — the chevron pulls the extra rows down/up.
const MENU_ITEMS = [
  { id: "campaigns", icon: RectangleStackIcon, label: "Campaigns", alwaysVisible: true },
  { id: "plan", icon: ClipboardDocumentListIcon, label: "Plans", alwaysVisible: true },
  { id: "assets", icon: PhotoIcon, label: "Assets", alwaysVisible: true },
  { id: "research", icon: MagnifyingGlassIcon, label: "Research", alwaysVisible: true },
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
      className="relative flex flex-col items-center gap-1 w-full rounded-lg px-1 py-2 text-sm text-slate transition-colors hover:text-ink"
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
    <nav className="shrink-0 w-fit flex flex-col bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm py-3 px-1 overflow-hidden">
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
            </motion.div>
          )}
        </AnimatePresence>

        <hr className="border-slate/15 my-1.5 mx-2" />

        {/* Expand/Collapse — the chevron pulls the extra rows down or tucks
            them back up. The rail width stays fixed. */}
        <SidebarButton
          icon={isMenuExpanded ? ChevronUpIcon : ChevronDownIcon}
          label={isMenuExpanded ? "Less" : "More"}
          onClick={toggleMenu}
        />
      </div>
    </nav>
  );
}
