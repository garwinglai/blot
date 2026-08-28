"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  RectangleStackIcon,
  MagnifyingGlassIcon,
  ShoppingBagIcon,
  PhotoIcon,
  PaintBrushIcon,
  DocumentIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  Cog6ToothIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { RAIL_CARD } from "../railCard";
import SidebarButton from "./SidebarButton";

// `alwaysVisible` items stay pinned. Everything below the divider only appears
// once the menu is expanded — the chevron pulls the extra rows down/up.
const MENU_ITEMS = [
  { id: "campaigns", icon: RectangleStackIcon, label: "Campaigns", alwaysVisible: true },
  { id: "assets", icon: PhotoIcon, label: "Assets", alwaysVisible: true },
  { id: "research", icon: MagnifyingGlassIcon, label: "Research", alwaysVisible: true },
  // ⚠️ A PLAIN PAGE, NOT A PAGE WITH A MAGNIFIER ON IT. "Research" sits directly above this and is
  // a magnifying glass, so a document-with-magnifying-glass beside it read as a variant of Research
  // rather than a place of its own — two lenses in adjacent rows, at 20px, telling the eye these are
  // the same kind of thing. The label already says what it is; the icon only has to be distinct.
  { id: "landing", icon: DocumentIcon, label: "Site", alwaysVisible: true },
  { id: "brandkit", icon: PaintBrushIcon, label: "Brand" },
  { id: "products", icon: ShoppingBagIcon, label: "Products" },
];

const EASE = [0.4, 0, 0.2, 1];
const DURATION = 0.24;

export default function AppSidebar() {
  const { activePanel, openPanel, closePanel, isMenuExpanded, toggleMenu } = useWorkspace();

  const handlePanelClick = (panelId) => {
    if (activePanel === panelId) closePanel();
    else openPanel(panelId);
  };

  return (
    // min-h-0 (not shrink-0) lets the card shrink within the left column's full
    // height, so an expanded menu caps at the viewport instead of running off the
    // bottom. z-[70] keeps the expanded card above the feedback widget (z-60).
    <nav className={`w-full min-h-0 flex flex-col ${RAIL_CARD} overflow-hidden relative z-[70]`}>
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

                {/* Settings — a panel on the home surface. Lives under "More"
                    alongside the other expanded rows. */}
                <SidebarButton
                  icon={Cog6ToothIcon}
                  label="Settings"
                  active={activePanel === "settings"}
                  onClick={() => handlePanelClick("settings")}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Sticky footer — the expand toggle stays reachable without scrolling the
          list. Chevron only: it points the way on its own, and "More"/"Less" was
          the arrow spelled out under the arrow. The name lives on the accessible
          label instead, where a screen reader still needs it. */}
      <div className="shrink-0 border-t border-slate/15 px-1.5 py-1">
        <SidebarButton
          compact
          icon={isMenuExpanded ? ChevronUpIcon : ChevronDownIcon}
          ariaLabel={isMenuExpanded ? "Show less" : "Show more"}
          onClick={toggleMenu}
        />
      </div>
    </nav>
  );
}
