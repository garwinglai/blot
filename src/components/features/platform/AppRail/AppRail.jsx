"use client";

import { useCallback, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  ChatBubbleOvalLeftIcon,
  ClockIcon,
  GlobeAltIcon,
  PaintBrushIcon,
  PhotoIcon,
  PuzzlePieceIcon,
  RectangleStackIcon,
  ShoppingBagIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { FeatureRequestButton, FeedbackButton } from "@/components/features/feedback";
import TrialRailRow from "@/components/features/billing/TrialRailRow";
import { NotificationBell } from "../NotificationBell";
import { UsageMeter } from "../UsageMeter";
import { RAIL_COLLAPSED_PX, RAIL_EXPANDED_PX } from "../railMetrics";
import { warmPanel } from "../panelWarmup";
import { RailProvider } from "./RailContext";
import RailRow from "./RailRow";
import RailLogo from "./RailLogo";
import RailUserMenu from "./RailUserMenu";

/**
 * The panels, in the order an owner meets them.
 *
 * ⚠️ RESEARCH IS NOT MISSING, IT MOVED. Competitor ads are a tab of Creatives now
 * (see CreativesTabs) — the same public Ad Library, one click from the creatives
 * it exists to inform, instead of a fifth destination competing with them. The
 * `research` panel id still exists and still deep-links; nothing points at it from
 * here.
 *
 * ⚠️ SETTINGS IS NOT MISSING EITHER. It lives behind the account row at the foot of
 * the rail — see RailUserMenu. Integrations used to live there too, as a settings
 * tab; it is a row of its own now because connecting Meta is not account admin,
 * it is the step the whole product waits on.
 */
const PANEL_ITEMS = [
  { id: "campaigns", icon: RectangleStackIcon, label: "Campaigns" },
  // ⚠️ TWO PANELS, ONE ROW. Competitor ads is the `research` panel rendered as the
  // third Creatives tab, so without `also` the row would go dark the moment you
  // opened that tab — the rail saying you are nowhere while the panel says you are
  // in Creatives.
  { id: "assets", icon: PhotoIcon, label: "Creatives", also: ["research"] },
  // ⚠️ A GLOBE, NOT A DOCUMENT AND NOT A BROWSER WINDOW. It was DocumentIcon,
  // which made a third rectangle in a six-row column — Campaigns is a stack of
  // them and Creatives is a photo frame — and at 18px this column is sorted by
  // silhouette before anything else is read. WindowIcon is the more literal
  // "web page" but it is a rectangle too, so it fixes nothing. The globe is the
  // only round shape here, which is what makes the row findable without reading
  // it, and it says "a page on the web" rather than "a file". The usual globe
  // risk (locale, region) does not apply: nothing in this rail switches either.
  { id: "landing", icon: GlobeAltIcon, label: "Landing page" },
  { id: "products", icon: ShoppingBagIcon, label: "Products" },
  { id: "brandkit", icon: PaintBrushIcon, label: "Brand" },
  { id: "integrations", icon: PuzzlePieceIcon, label: "Integrations" },
];

const EASE = [0.4, 0, 0.2, 1];

/**
 * The whole left side of the app: logo, chat controls, panel nav, the three
 * account-level buttons, and who is signed in.
 *
 * ⚠️ IT USED TO BE THREE SURFACES — a New/History card, the panel nav, and a fixed
 * bottom-left dock — stacked in one column but never quite reading as one thing:
 * three borders, two widths, and a chevron that hid half the destinations behind
 * a label that named nothing. This is one rail, every row is `icon | name`, and
 * hovering it is what shows the names.
 *
 * ⚠️ IT FLOATS OVER THE WORKSPACE. The layout reserves only RAIL_COLLAPSED_PX, so
 * expanding never reflows the panel or the chat under it. See railMetrics.js.
 */
export default function AppRail() {
  const { activePanel, openPanel, closePanel, triggerNewChat, triggerLibrary } = useWorkspace();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // Rows that have a dropdown open. Those dropdowns hang off the rail's right
  // edge, so reaching one takes the pointer out of the rail — see RailContext.
  const [openMenus, setOpenMenus] = useState(() => new Set());

  const setMenuOpen = useCallback((id, open) => {
    setOpenMenus((prev) => {
      if (prev.has(id) === open) return prev;
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const expanded = hovered || focused || openMenus.size > 0;
  const rail = useMemo(() => ({ expanded, setMenuOpen }), [expanded, setMenuOpen]);

  const handlePanelClick = (panelId) => {
    if (activePanel === panelId) closePanel();
    else openPanel(panelId);
  };

  return (
    <RailProvider value={rail}>
      <motion.nav
        aria-label="Main"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        // Keyboard users never hover. Focus is the same idea for them, and without
        // it tabbing into the rail walks a column of unlabelled icons.
        //
        // ⚠️ :focus-visible, NOT PLAIN FOCUS. A mouse click focuses the button it
        // lands on, so honouring every focus left the rail pinned open after every
        // click on a nav row — it stayed 216px wide, covering the left of the panel
        // that had just opened, until you clicked somewhere else.
        onFocus={(e) => {
          if (e.target.matches?.(":focus-visible")) setFocused(true);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
        }}
        initial={false}
        animate={{ width: expanded ? RAIL_EXPANDED_PX : RAIL_COLLAPSED_PX }}
        transition={{ duration: 0.18, ease: EASE }}
        // z-[80] clears the panel column (z-30) and the welcome tour (z-20) so an
        // expanded rail is never underneath them, and stays below modals (z-100).
        // No overflow clipping: the dropdowns open out of this element.
        //
        // ⚠️ `bg-sand`, THE SUNKEN TIER — IT WAS `bg-paper` AND HAD TO MOVE. The
        // panel is flush against this element now (RAIL_GUTTER_REM is 0), and two
        // adjacent full-height surfaces painting the SAME colour do not read as a
        // nav beside a panel, they read as one plane with a stray line down it.
        // The rail is chrome, so it takes the ground the chat already paints and
        // the panel keeps `paper` as the one lifted plane between them. With no
        // panel open the rail and the chat are deliberately one continuous
        // surface, which is the /start conversation's look.
        className="absolute inset-y-0 left-0 z-[80] flex flex-col border-r border-slate/20 bg-sand"
      >
        <RailLogo />

        <div className="flex flex-col gap-0.5 px-1.5 pb-1.5">
          <RailRow icon={ChatBubbleOvalLeftIcon} label="New chat" onClick={triggerNewChat} />
          <RailRow icon={ClockIcon} label="History" onClick={triggerLibrary} />
        </div>

        <hr className="mx-3 border-slate/15" />

        {/* The only part that scrolls, and it clips on both axes — which is fine
            here (a name that does not fit is a name we are hiding anyway) and is
            exactly why no dropdown lives in this group. */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-1.5 py-1.5 [scrollbar-width:thin]">
          <div className="flex flex-col gap-0.5">
            {PANEL_ITEMS.map((item) => (
              <RailRow
                key={item.id}
                icon={item.icon}
                label={item.label}
                active={activePanel === item.id || !!item.also?.includes(activePanel)}
                onClick={() => handlePanelClick(item.id)}
                // ⚠️ THE HOVER IS THE HEAD START, AND IT WAS BEING THROWN AWAY.
                // Reaching a row means crossing the rail to read the names, which
                // is a few hundred milliseconds of advance notice that used to buy
                // nothing: the chunk fetch and the first request both waited for
                // the click and then ran in series behind a skeleton. Focus counts
                // too, or keyboard users get none of it. See panelWarmup.js.
                onMouseEnter={() => warmPanel(item.id)}
                onFocus={() => warmPanel(item.id)}
              />
            ))}
          </div>
        </div>

        {/* Where the trial countdown lands when its floating pill is closed —
            last thing above the divider, so it reads as a note about the account
            rather than as a seventh destination. Renders nothing until the pill
            is closed, and nothing at all once the trial ends. */}
        <TrialRailRow />

        {/* ⚠️ THE REQUEST BUTTON IS ABOVE THIS GROUP, NOT IN IT. Notifications,
            Usage and Feedback are quiet rows you reach for when something is
            wrong or you want to check on yourself; a feature request is the one
            thing here we want people to volunteer. It gets its own surface and
            the gap below it, or it is a fourth grey row nobody sees. */}
        <div className="shrink-0 border-t border-slate/15 px-1.5 pt-2 pb-1.5">
          <FeatureRequestButton />
          <div className="mt-2 flex flex-col gap-0.5">
            <NotificationBell />
            <UsageMeter />
            <FeedbackButton />
          </div>
        </div>

        <div className="shrink-0 border-t border-slate/15 px-1.5 py-1.5">
          <RailUserMenu />
        </div>
      </motion.nav>
    </RailProvider>
  );
}
