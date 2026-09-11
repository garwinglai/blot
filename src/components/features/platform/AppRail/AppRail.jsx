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
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";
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
 * The panels, in the order an owner meets them.
 *
 * ⚠️ RESEARCH IS NOT MISSING, IT MOVED. Competitor ads are a tab of Creatives now
 * (see CreativesTabs) — the same public Ad Library, one click from the creatives
 * it exists to inform, instead of a fifth destination competing with them. The
 * `research` panel id still exists and still deep-links; nothing points at it from
 * here.
 *
 * ⚠️ SETTINGS IS NOT MISSING EITHER, AND NOR IS INTEGRATIONS. Both live behind
 * the account row at the foot of the rail — see RailUserMenu. Integrations had a
 * row of its own for a while, on the reasoning that connecting Meta is the step
 * the whole product waits on; it is a once-per-account job rather than a place
 * anyone returns to, so it is back in the account menu and the rail is a row
 * shorter for it. Owner's call 2026-09-10.
 *
 * ⚠️ LANDING PAGE IS GONE FROM HERE ON A KILL SWITCH, NOT DELETED. The panel,
 * its routes and its deep links all still work — this only stops it being a
 * destination people can walk into. See landingPageEnabled.js, and note that the
 * two welcome-tutorial steps pointing at this row are gated by the same flag.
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
  ...(LANDING_PAGE_ENABLED
    ? [{ id: "landing", icon: GlobeAltIcon, label: "Landing page" }]
    : []),
  { id: "products", icon: ShoppingBagIcon, label: "Products" },
  { id: "brandkit", icon: PaintBrushIcon, label: "Brand" },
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
  const { activePanel, openPanel, closePanel, triggerNewChat, triggerLibrary, newChatSignal } = useWorkspace();
  /**
   * The welcome tutorial's third step is "hover the menu on the left", so the
   * rail is where the walkthrough first becomes physical.
   *
   * ⚠️ THE HOVER ITSELF IS THE STEP, AND IT IS RECORDED THE FIRST TIME THE RAIL
   * IS ALLOWED TO OPEN. Before that step the rail deliberately does not expand —
   * a menu that slides open while Blot is still explaining the chat is a
   * distraction, and the "hover me" instruction lands better against a rail that
   * has never moved.
   */
  const { settling: tutorialSettling, isUnlocked, finaleShown, enrolled } = useTutorial();

  /**
   * The walkthrough's last instruction, and whether it has been followed.
   *
   * ⚠️ THE GLOW HAS TO STOP WHEN THEY DO THE THING. `finaleShown` is session
   * state that never goes back down, so the ring sat on New chat for the rest of
   * the visit — including inside the fresh chat it had just asked for, where it
   * is a menu row lit for something already done. Owner's report 2026-09-10.
   *
   * ⚠️ THE SIGNAL AT THE MOMENT IT LIT, NOT A BOOLEAN. `newChatSignal` is a
   * counter the workspace bumps on every new chat, so comparing against the value
   * captured when the ending appeared answers "have they started one SINCE" — and
   * it covers both doors, the row itself and the button in Blot's last message,
   * because both go through triggerNewChat.
   */
  const litAtRef = useRef(null);
  if (finaleShown && litAtRef.current === null) litAtRef.current = newChatSignal;
  const askingForNewChat = enrolled && finaleShown && litAtRef.current === newChatSignal;
  /**
   * ⚠️ SETTLING COUNTS AS LOCKED, BECAUSE THE ALTERNATIVE IS THE WHOLE NAV
   * POPPING SHUT. `isUnlocked` fails open while nothing has answered — the right
   * default everywhere else — but on a first landing that paints the full menu
   * for a moment and then collapses it to a padlock, next to a chat column that
   * is already showing the walkthrough loading. One screen, one state.
   *
   * ⚠️ SAFE ONLY BECAUSE `settling` ALWAYS ENDS. It needs a live tutorial or a
   * hint that one fetch resolves, so nothing here can strand an ordinary account
   * behind a locked rail. See isTutorialSettling.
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

  /**
   * ⚠️ THE `rail_hover` STEP AND ITS markDone EFFECT WENT TOGETHER, 2026-09-10.
   * The walkthrough used to spend a step teaching people to hover a menu, which
   * is a gesture they already know, in the flow where they are deciding whether
   * this thing respects their time. The rail now unlocks on the first step
   * instead (see TUTORIAL_STEPS) and the tour gets on with the profile.
   */

  const handlePanelClick = (panelId) => {
    if (activePanel === panelId) closePanel();
    else openPanel(panelId);
  };

  /**
   * ⚠️ THE "HOVER ME" BEACON WENT WITH THE STEP IT BELONGED TO. It was a blurred
   * ring hung off the rail's outer edge for the one step that asked the owner to
   * find the menu, and with that step gone it had no condition left that could
   * ever be true. The rail's per-row TutorialGlow is untouched and is still how
   * the walkthrough says "click this one".
   */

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
        // ⚠️ NO OPACITY ON THE NAV ITSELF WHILE IT IS LOCKED. This used to carry
        // `opacity-40`, and TutorialRailLock is a CHILD of this element — so the
        // dim applied to the overlay's own mark and label as well, which is the
        // one thing on screen that had to stay legible. The overlay's scrim does
        // the muting now, over content that is still painted at full strength.
        className="absolute inset-y-0 left-0 z-[80] flex flex-col border-r border-slate/20 bg-sand"
      >
        {/* One statement over the whole nav while the tutorial has it shut,
            instead of a padlock on every row. Lifts at step three, when the
            walkthrough starts asking the owner to open panels from here. */}
        <TutorialRailLock />

        <RailLogo />

        {/* ⚠️ BOTH ARE LOCKED DURING THE TUTORIAL, AND New chat IS THE ONE THAT
            MATTERS. The walkthrough lives in one thread whose script is derived
            from that thread being open, so a fresh chat would strand the owner
            in an empty conversation with a composer they cannot type in. */}
        <div className="flex flex-col gap-0.5 px-1.5 pb-1.5">
          {/* ⚠️ THE LAST THING THE WALKTHROUGH ASKS FOR IS A FRESH THREAD, and
              this is the only pointer it gets. The step glows are driven by
              `highlightFeatures`, which returns the CURRENT step's features and
              is therefore empty once the tour is over — so the one instruction
              that lands after the ending needs its own condition.

              ⚠️ IT FOLLOWS THE CLOSING WORD, NOT THE THIRD TICK. Ticking the last
              task no longer ends the tour by itself; the owner presses "Completed
              tasks" in the dock and Blot's last line is "try starting a new chat
              from the left menu". Glowing before that was a menu row lighting up
              for an instruction nobody had been given. */}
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
                // ⚠️ THE GLOW IS THE WALKTHROUGH'S ONLY POINTER, and only the
                // current step's rows can paint it — TutorialGlow matches against
                // that step's feature set, which is usually one row and is two on
                // Creatives. See tutorialSteps.highlightFeatures.
                overlay={<TutorialGlow feature={item.id} />}
                active={activePanel === item.id || !!item.also?.includes(activePanel)}
                onClick={() => handlePanelClick(item.id)}
                // ⚠️ THE HOVER IS THE HEAD START, AND IT WAS BEING THROWN AWAY.
                // Reaching a row means crossing the rail to read the names, which
                // is a few hundred milliseconds of advance notice that used to buy
                // nothing: the chunk fetch and the first request both waited for
                // the click and then ran in series behind a skeleton. Focus counts
                // too, or keyboard users get none of it. See panelWarmup.js.
                // A locked row is not about to be clicked, so warming its chunk
                // is a download nobody asked for.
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

        {/* ⚠️ THE REQUEST BUTTON IS ABOVE THIS GROUP, NOT IN IT. Notifications
            and Feedback are quiet rows you reach for when something is wrong;
            a feature request is the one thing here we want people to volunteer.
            It gets its own surface and the gap below it, or it is a third grey
            row nobody sees.

            ⚠️ USAGE IS NOT MISSING, IT MOVED. Credit balance is account admin,
            not a destination, and it had a whole row plus a popover that only
            repeated the bars the billing tab already draws. It is one row in
            the account menu now — see RailUserMenu — and the rail is a row
            shorter for it. */}
        <div className="shrink-0 border-t border-slate/15 px-1.5 pt-2 pb-1.5">
          <FeatureRequestButton />
          <div className="mt-2 flex flex-col gap-0.5">
            <NotificationBell />
            <FeedbackButton />
          </div>
        </div>

        {/* ⚠️ `relative z-20` LIFTS THE ACCOUNT ROW ABOVE TutorialRailLock, and
            that is a safety rule rather than a layout preference. Sign out and
            the route to billing live behind this row, and the welcome tutorial
            must never be able to cover either — every trial ends, and stranding
            someone between an expired trial and the payment screen is worse than
            a tutorial nobody finishes. Structural rather than a bottom-N guess
            on the overlay, which would drift the first time this row changes
            height. Same reasoning as ALWAYS_OPEN in tutorialSteps. */}
        <div className="relative z-20 shrink-0 border-t border-slate/15 px-1.5 py-1.5 bg-sand">
          <RailUserMenu />
        </div>
      </motion.nav>
    </RailProvider>
  );
}
