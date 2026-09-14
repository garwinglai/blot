"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ChatBubbleOvalLeftIcon,
  ClockIcon,
  GlobeAltIcon,
  PaintBrushIcon,
  PhotoIcon,
  RectangleStackIcon,
  ShoppingBagIcon,
} from "@heroicons/react/24/outline";
import { RAIL_ROWS } from "@/lib/workspace/railRows";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useTutorial } from "@/contexts/TutorialContext";
import { FEATURE } from "@/lib/tutorial/tutorialSteps";
import { TutorialGlow, TutorialRailLock } from "@/components/features/tutorial";
import { FeatureRequestButton, FeedbackButton } from "@/components/features/feedback";
import TrialRailRow from "@/components/features/billing/TrialRailRow";
import { NotificationBell } from "../NotificationBell";
import { RAIL_COLLAPSED_PX, RAIL_EXPANDED_PX } from "../railMetrics";
import { warmPanel } from "../panelWarmup";
import { RailProvider } from "./RailContext";
import RailRow from "./RailRow";
import RailLogo from "./RailLogo";
import RailUserMenu from "./RailUserMenu";

/**
 * The panel rows come from RAIL_ROWS so the tutorial's "Next up" headings are
 * tested against the menu people actually see. Settings and Integrations live
 * in RailUserMenu. The landing row is behind LANDING_PAGE_ENABLED.
 */
const ROW_ICONS = {
  campaigns: RectangleStackIcon,
  assets: PhotoIcon,
  // The only round icon in the column, so the row is findable by shape at 18px.
  landing: GlobeAltIcon,
  products: ShoppingBagIcon,
  brandkit: PaintBrushIcon,
};
// Competitor ads is the `research` panel shown as a Creatives tab, so the
// Creatives row stays lit while that tab is open.
const ROW_ALSO = { assets: ["research"] };
const PANEL_ITEMS = RAIL_ROWS.map((row) => ({ ...row, icon: ROW_ICONS[row.id], also: ROW_ALSO[row.id] }));

const EASE = [0.4, 0, 0.2, 1];

/**
 * The whole left side of the app: logo, chat controls, panel nav, the three
 * account-level buttons, and who is signed in.
 *
 * One rail: every row is `icon | name`, and hovering it is what shows the
 * names.
 *
 * ⚠️ It floats over the workspace. The layout reserves only RAIL_COLLAPSED_PX,
 * so expanding never reflows the panel or the chat under it. See railMetrics.js.
 */
export default function AppRail() {
  const { activePanel, openPanel, closePanel, triggerNewChat, triggerLibrary, newChatSignal } = useWorkspace();
  /**
   * The welcome tutorial's third step is "hover the menu on the left", so the
   * rail is where the walkthrough first becomes physical.
   *
   * ⚠️ The hover itself is the step, recorded the first time the rail is
   * allowed to open. Before that step the rail deliberately does not expand —
   * a menu that slides open while Blot is still explaining the chat is a
   * distraction, and the "hover me" instruction lands better against a rail
   * that has never moved.
   */
  const { settling: tutorialSettling, isUnlocked, finaleShown, enrolled } = useTutorial();

  /**
   * The walkthrough's last instruction, and whether it has been followed.
   *
   * ⚠️ The glow has to stop when they do the thing. `finaleShown` is session
   * state that never goes back down, so without this the ring would sit on New
   * chat for the rest of the visit — including inside the fresh chat it had
   * just asked for, where it would be a menu row lit for something already done.
   *
   * ⚠️ The signal at the moment it lit, not a boolean: `newChatSignal` is a
   * counter the workspace bumps on every new chat, so comparing against the
   * value captured when the ending appeared answers "have they started one
   * since" — and it covers both doors, the row itself and the button in
   * Blot's last message, since both go through triggerNewChat.
   */
  const litAtRef = useRef(null);
  if (finaleShown && litAtRef.current === null) litAtRef.current = newChatSignal;
  const askingForNewChat = enrolled && finaleShown && litAtRef.current === newChatSignal;
  /**
   * ⚠️ Settling counts as locked, because the alternative is the whole nav
   * popping shut: `isUnlocked` fails open while nothing has answered, the
   * right default everywhere else, but on a first landing that would paint
   * the full menu for a moment and then collapse it to a padlock.
   *
   * ⚠️ Safe only because `settling` always ends: it needs a live tutorial or a
   * hint that one fetch resolves, so nothing here can strand an ordinary
   * account behind a locked rail. See isTutorialSettling.
   */
  const isLocked = useCallback(
    (feature) => tutorialSettling || !isUnlocked(feature),
    [tutorialSettling, isUnlocked],
  );
  const railUnlocked = !isLocked(FEATURE.RAIL);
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

  const expanded = (hovered || focused || openMenus.size > 0) && railUnlocked;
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
        // ⚠️ :focus-visible, not plain focus. A mouse click focuses the button it
        // lands on, so honouring every focus would leave the rail pinned open
        // after every click on a nav row — 216px wide, covering the left of the
        // panel that had just opened, until you clicked somewhere else.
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
        // ⚠️ `bg-sand`, the sunken tier: the panel is flush against this element
        // (RAIL_GUTTER_REM is 0), and two adjacent full-height surfaces painting
        // the same colour don't read as a nav beside a panel, they read as one
        // plane with a stray line down it. The rail is chrome, so it takes the
        // ground the chat already paints and the panel keeps `paper` as the one
        // lifted plane between them. With no panel open the rail and the chat
        // are deliberately one continuous surface, which is the /start
        // conversation's look.
        // ⚠️ No opacity on the nav itself while it's locked: TutorialRailLock is
        // a child of this element, so dimming the nav would dim the overlay's own
        // mark and label too, the one thing on screen that has to stay legible.
        // The overlay's scrim does the muting, over content painted at full
        // strength.
        className="absolute inset-y-0 left-0 z-[80] flex flex-col border-r border-slate/20 bg-sand"
      >
        {/* One statement over the whole nav while the tutorial has it shut,
            instead of a padlock on every row. Lifts at step three, when the
            walkthrough starts asking the owner to open panels from here. */}
        <TutorialRailLock />

        <RailLogo />

        {/* ⚠️ Both are locked during the tutorial, and New chat is the one that
            matters. The walkthrough lives in one thread whose script is derived
            from that thread being open, so a fresh chat would strand the owner
            in an empty conversation with a composer they cannot type in. */}
        <div className="flex flex-col gap-0.5 px-1.5 pb-1.5">
          {/* ⚠️ The last thing the walkthrough asks for is a fresh thread, and
              this is the only pointer it gets. The step glows are driven by
              `highlightFeatures`, which returns the current step's features and
              is therefore empty once the tour is over, so the one instruction
              that lands after the ending needs its own condition.

              ⚠️ It follows the owner pressing "Completed tasks" in the dock,
              not the third tick, since Blot's last line ("try starting a new
              chat from the left menu") only appears at that point — glowing any
              earlier would light a menu row for an instruction nobody had been
              given yet. */}
          <RailRow
            icon={ChatBubbleOvalLeftIcon}
            label="New chat"
            onClick={triggerNewChat}
            locked={isLocked(FEATURE.NEW_CHAT)}
            overlay={askingForNewChat ? <span className="tutorial-glow-ring" aria-hidden="true" /> : null}
          />
          <RailRow
            icon={ClockIcon}
            label="History"
            onClick={triggerLibrary}
            locked={isLocked(FEATURE.HISTORY)}
          />
        </div>

        <hr className="mx-3 border-slate/15" />

        {/* The only part that scrolls, and it clips on both axes — which is fine
            here (a name that does not fit is a name we are hiding anyway) and is
            exactly why no dropdown lives in this group. */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-1.5 py-1.5 [scrollbar-width:thin]">
          <div className="flex flex-col gap-0.5">
            {PANEL_ITEMS.map((item) => {
              const locked = isLocked(item.id);
              return (
              <RailRow
                key={item.id}
                icon={item.icon}
                label={item.label}
                locked={locked}
                // ⚠️ The glow is the walkthrough's only pointer, and only the
                // current step's rows can paint it — TutorialGlow matches against
                // that step's feature set, which is usually one row and is two on
                // Creatives. See tutorialSteps.highlightFeatures.
                overlay={<TutorialGlow feature={item.id} />}
                active={activePanel === item.id || !!item.also?.includes(activePanel)}
                onClick={() => handlePanelClick(item.id)}
                // ⚠️ The hover is the head start: reaching a row means crossing
                // the rail to read the names, a few hundred milliseconds of
                // advance notice this spends warming the chunk and the first
                // request instead of leaving them to run in series behind a
                // skeleton after the click. Focus counts too, or keyboard users
                // get none of it. See panelWarmup.js. A locked row is not about
                // to be clicked, so warming its chunk is a download nobody asked
                // for.
                onMouseEnter={locked ? undefined : () => warmPanel(item.id)}
                onFocus={locked ? undefined : () => warmPanel(item.id)}
              />
              );
            })}
          </div>
        </div>

        {/* Where the trial countdown lands when its floating pill is closed —
            last thing above the divider, so it reads as a note about the account
            rather than as a seventh destination. Renders nothing until the pill
            is closed, and nothing at all once the trial ends. */}
        <TrialRailRow />

        {/* ⚠️ The request button is above this group, not in it. Notifications
            and Feedback are quiet rows you reach for when something is wrong;
            a feature request is the one thing here we want people to
            volunteer. It gets its own surface and the gap below it, or it's a
            third grey row nobody sees.

            Credit balance lives in the account menu (RailUserMenu), not here:
            it's account admin, not a destination. */}
        <div className="shrink-0 border-t border-slate/15 px-1.5 pt-2 pb-1.5">
          <FeatureRequestButton />
          <div className="mt-2 flex flex-col gap-0.5">
            <NotificationBell />
            <FeedbackButton />
          </div>
        </div>

        {/* ⚠️ `relative z-20` lifts the account row above TutorialRailLock, a
            safety rule rather than a layout preference. Sign out and the route
            to billing live behind this row, and the welcome tutorial must never
            be able to cover either — every trial ends, and stranding someone
            between an expired trial and the payment screen is worse than a
            tutorial nobody finishes. Structural rather than a bottom-N guess on
            the overlay, which would drift the first time this row changes
            height. Same reasoning as ALWAYS_OPEN in tutorialSteps. */}
        <div className="relative z-20 shrink-0 border-t border-slate/15 px-1.5 py-1.5 bg-sand">
          <RailUserMenu />
        </div>
      </motion.nav>
    </RailProvider>
  );
}
