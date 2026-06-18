"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  RectangleStackIcon,
  MagnifyingGlassIcon,
  ShoppingBagIcon,
  PhotoIcon,
  SwatchIcon,
  PaintBrushIcon,
  ClipboardDocumentListIcon,
  ArrowDownRightIcon,
  ArrowUpLeftIcon,
  MoonIcon,
  SunIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useTheme } from "@/contexts/ThemeContext";
import SidebarButton from "./SidebarButton";

// `alwaysVisible` items stay pinned when collapsed (search, asset, campaigns).
// Everything below the divider only appears once the menu is expanded — the
// bottom-right arrow signals there's more to reveal.
const MENU_ITEMS = [
  { id: "research", icon: MagnifyingGlassIcon, label: "Research", alwaysVisible: true },
  { id: "assets", icon: PhotoIcon, label: "Assets", alwaysVisible: true },
  { id: "canvas", icon: SwatchIcon, label: "Canvas", alwaysVisible: true },
  { id: "plan", icon: ClipboardDocumentListIcon, label: "Plans", alwaysVisible: true },
  { id: "campaigns", icon: RectangleStackIcon, label: "Campaigns", alwaysVisible: true },
  { id: "divider-1", divider: true },
  { id: "products", icon: ShoppingBagIcon, label: "Products" },
  { id: "brandkit", icon: PaintBrushIcon, label: "Brand Kit" },
];

const COLLAPSED_WIDTH = 56;

// Single easing + duration shared by the width slide and the row reveal, so the
// nav grows wider exactly as the extra rows grow in — one continuous motion.
const EASE = [0.4, 0, 0.2, 1];
const DURATION = 0.24;

// Appearance row — matches the SidebarButton row metrics (gap, padding, icon
// size) but ends in a switch instead of being click-anywhere. The label states
// the current theme ("Light" / "Dark"); the switch is the control. Rendered in
// the off-screen mirror too (with no theme props → the longer "Light" label) so
// the expanded-width measurement always reserves room for the switch.
function ThemeToggleRow({ isDark, mounted, onToggle }) {
  const on = mounted && isDark;
  const Icon = on ? MoonIcon : SunIcon;
  return (
    <div className="flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-sm text-slate">
      <Icon className="w-5 h-5 shrink-0" />
      {/* No truncate: the off-screen mirror measures this row (the widest in the
          nav, thanks to the switch) so the expanded width always fits it. Use
          whitespace-nowrap only, so the label can never be clipped. */}
      <span className="whitespace-nowrap">{on ? "Dark" : "Light"}</span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Toggle dark mode"
        onClick={onToggle}
        className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ml-auto ${
          on ? "bg-plum" : "bg-silver"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-cream transition-transform ${
            on ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

export default function AppSidebar() {
  const { activePanel, canvasEdit, openPanel, closePanel, isMenuExpanded, toggleMenu } = useWorkspace();
  const { isDark, toggle: toggleTheme, mounted } = useTheme();
  const measureRef = useRef(null);
  const [expandedWidth, setExpandedWidth] = useState(null);

  useLayoutEffect(() => {
    const measure = () => {
      // getBoundingClientRect().width is fractional; offsetWidth rounds down,
      // which can leave the content 1px short and trigger the label ellipsis.
      // Round up so the expanded nav always has room for the widest label.
      if (measureRef.current) {
        setExpandedWidth(Math.ceil(measureRef.current.getBoundingClientRect().width));
      }
    };
    measure();
    // Re-measure once web fonts are ready. The first pass runs against the
    // fallback font, which is narrower, so the labels (e.g. "Campaigns") clip
    // once the real font swaps in. Fonts API resolves immediately if cached.
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {});
    }
  }, []);

  const handlePanelClick = (panelId) => {
    if (activePanel === panelId) {
      // While editing a chat creative, the canvas is showing that isolated
      // session — so the canvas icon means "back to my workspace", not close.
      if (panelId === "canvas" && canvasEdit) openPanel("canvas");
      else closePanel();
    } else {
      openPanel(panelId);
    }
  };

  return (
    <>
      {/* Off-screen mirror — measures the natural expanded width once so motion
          animates between concrete pixel values. Must match the real nav's
          box geometry exactly (padding + border) so the border-box width it
          reports leaves the same content room; otherwise the visible nav's
          border eats 2px and the widest label ("Campaigns") truncates. */}
      <nav
        ref={measureRef}
        aria-hidden
        className="absolute -left-[9999px] top-0 invisible pointer-events-none flex flex-col py-3 px-1.5 border border-slate/20"
      >
        <div className="flex flex-col gap-0.5">
          {MENU_ITEMS.map((item) =>
            item.divider ? (
              <hr key={item.id} className="border-slate/15 my-1.5 mx-2" />
            ) : (
              <SidebarButton key={item.id} icon={item.icon} label={item.label} expanded measure />
            )
          )}
          <ThemeToggleRow />
          <hr className="border-slate/15 my-1.5 mx-2" />
          <SidebarButton icon={ArrowUpLeftIcon} label="Collapse" expanded measure />
        </div>
      </nav>

      <motion.nav
        animate={{ width: isMenuExpanded ? (expandedWidth ?? "auto") : COLLAPSED_WIDTH }}
        transition={{ duration: DURATION, ease: EASE }}
        className="shrink-0 flex flex-col bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm py-3 px-1.5 overflow-hidden"
      >
        <div className="flex flex-col gap-0.5">
          {/* Pinned items — always mounted, only their labels reveal/tuck. */}
          {MENU_ITEMS.filter((item) => item.alwaysVisible).map((item) => (
            <SidebarButton
              key={item.id}
              icon={item.icon}
              label={item.label}
              active={activePanel === item.id}
              expanded={isMenuExpanded}
              onClick={() => handlePanelClick(item.id)}
            />
          ))}

          {/* Expanded-only rows — divider, secondary nav, and the appearance
              toggle. Wrapped so they grow/collapse their height in lockstep with
              the nav width instead of popping in and out. overflow-hidden clips
              the rows while the block's height animates. */}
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
                    expanded
                    onClick={() => handlePanelClick(item.id)}
                  />
                ))}
                {/* Appearance toggle — label states the current theme; the
                    switch flips it. Gated on `mounted` so it reflects the
                    resolved theme after hydration without a mismatch. */}
                <ThemeToggleRow isDark={isDark} mounted={mounted} onToggle={toggleTheme} />
              </motion.div>
            )}
          </AnimatePresence>

          <hr className="border-slate/15 my-1.5 mx-2" />

          {/* Expand/Collapse — the diagonal arrow direction signals the action:
              bottom-right reveals more items, top-left tucks them away. */}
          <SidebarButton
            icon={isMenuExpanded ? ArrowUpLeftIcon : ArrowDownRightIcon}
            label={isMenuExpanded ? "Collapse" : "Expand"}
            expanded={isMenuExpanded}
            onClick={toggleMenu}
          />
        </div>
      </motion.nav>
    </>
  );
}
