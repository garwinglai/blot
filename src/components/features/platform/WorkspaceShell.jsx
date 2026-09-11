"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import ChatContextChip from "@/app/(platform)/ChatContextChip";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { useMetaAccounts } from "@/hooks";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import ContextPanel from "./ContextPanel";
import PanelNavDock from "./PanelNavDock";
import PersistentChatPanel from "./PersistentChatPanel";

const MIN_PANEL_PCT = 20;
const MAX_PANEL_PCT = 80;
// ⚠️ ONE OPEN WIDTH FOR EVERY PANEL — 65% of the workspace, chat keeps the rest.
// This used to be a per-panel table (50 for landing and brand kit, 62 for docs,
// 66 for research, 70 for campaigns) and each number was defensible on its own,
// but a reader who opens two panels in a row does not see two considered widths,
// they see the app moving under them. The pairing argument that pinned landing
// and brand kit together applies to all of them.
//
// ⚠️ AN EVEN SPLIT, OWNER'S CALL 2026-09-10. It was 65, on the reasoning that a
// panel is the thing being looked at and chat is the thing being typed into. In
// practice the panel is where the owner CHECKS Blot's work and the chat is where
// they argue with it, and those deserve the same room: at 65/35 the chat column
// was narrow enough to wrap Blot's paragraphs every few words, which is the
// problem the 65 was itself introduced to soften. Half and half stops the app
// having an opinion about which side matters, and the splitter is right there
// for anyone who wants otherwise.
//
// The pixel floors below still apply, so a narrow window gives the panel its
// minimum rather than a strict half.
const DEFAULT_PANEL_PCT = 50;

// Hard pixel floor for the panel, on top of the percent floor. Per-panel: the
// dense table panels (campaign detail + plan brief carry multi-column financial
// tables and a two-column report layout) need more room than the lighter grid
// panels (products/assets/brand kit reflow their card grids down to one column).
// Percent-only clamping lets 20% collapse to ~250px on small laptops, so we
// enforce these floors on top. Anything unlisted uses DEFAULT_MIN_PANEL_PX.
const DEFAULT_MIN_PANEL_PX = 400;
const MIN_PANEL_PX_BY_PANEL = {
  campaigns: 480,
  research: 420,
  products: 360,
  assets: 360,
  // Same floor as landing (DEFAULT_MIN_PANEL_PX), written out rather than left
  // to fall through: these two are the cards the welcome screen offers side by
  // side, so they must not resize differently when the window is small.
  brandkit: 400,
  // Guides carry a fixed 176px index rail beside the prose (plus an on-this-page
  // rail that hides itself when there is no room), so the floor has to leave a
  // readable measure next to them rather than squeezing text to a column.
  docs: 700,
};

// Convert the active panel's pixel floor into a percentage of the current
// container so it can be applied alongside the percent clamps. Falls back to the
// percent floor when the container hasn't measured yet.
function minPanelPct(containerWidth, panel) {
  if (!containerWidth) return MIN_PANEL_PCT;
  const px = MIN_PANEL_PX_BY_PANEL[panel] ?? DEFAULT_MIN_PANEL_PX;
  return Math.max(MIN_PANEL_PCT, (px / containerWidth) * 100);
}

export default function WorkspaceShell() {
  const { activePanel, closePanel } = useWorkspace();
  const { accounts } = useMetaAccounts();
  const containerRef = useRef(null);
  const [panelPct, setPanelPct] = useState(DEFAULT_PANEL_PCT);
  const [isDragging, setIsDragging] = useState(false);

  // Snap back to the default width every time the active panel changes, so a
  // panel dragged wider doesn't hand its width to the next one opened. Effect
  // fires only on activePanel transitions, so dragging the splitter mid-session
  // doesn't get clobbered.
  useEffect(() => {
    if (!activePanel) return;
    const minPct = minPanelPct(containerRef.current?.getBoundingClientRect().width, activePanel);
    setPanelPct(Math.min(MAX_PANEL_PCT, Math.max(minPct, DEFAULT_PANEL_PCT)));
  }, [activePanel]);

  // Percent-based width scales with the container, so shrinking the window can
  // push a fixed pct below MIN_PANEL_PX. Re-clamp on resize to keep the floor.
  useEffect(() => {
    if (!activePanel) return;
    const onResize = () => {
      const minPct = minPanelPct(containerRef.current?.getBoundingClientRect().width, activePanel);
      setPanelPct((p) => Math.min(MAX_PANEL_PCT, Math.max(minPct, p)));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activePanel]);

  const handleMouseDown = useCallback((e) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setPanelPct(Math.min(MAX_PANEL_PCT, Math.max(minPanelPct(rect.width, activePanel), pct)));
    };
    const onUp = () => setIsDragging(false);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isDragging, activePanel]);

  // Single persistent container: animate width 0 ↔ panelPct based on whether
  // any panel is active. The container never unmounts, so the panels rendered
  // inside ContextPanel keep their state across open/close cycles.
  // No horizontal padding at all: the left rail column carries the gutter on
  // that side (its pr-3), and the chat card on this side is cut into the
  // viewport's right edge the same way the rail is cut into the left, so the
  // workspace spans the whole width between them.
  // ⚠️ THE CURRENCY FLOOR FOR THE WHOLE WORKSPACE, AND THE ONLY ONE THE CHAT
  // COLUMN GETS. Approval cards render inside PersistentChatPanel, which is not
  // under CampaignsPanel or CampaignDetailContent — the two providers that used
  // to be the only ones. Without this the cards would call useMoney() outside
  // any provider, get the "USD" default, and print a euro budget as dollars
  // with no error anywhere to say so.
  //
  // The first account matches what the server side reads: getMetaIntegration
  // takes integrations[0] and getAdCurrency reads its metadata, so the numbers
  // the card renders and the words Blot wrote about them agree.
  //
  // Panels still declare their own inside this one. That is the point of
  // CurrencyProvider inheriting rather than resetting: CampaignDetailContent
  // names the currency of the campaign actually on screen (which may be a
  // second ad account), and falls back to this when it has none yet.
  const workspaceCurrency = accounts?.[0]?.currency;

  return (
    <CurrencyProvider currency={workspaceCurrency}>
    {/* ⚠️ NO PADDING ON THE CONTAINER — IT IS ON THE CHAT COLUMN INSTEAD. The
        pt-3/pb-3 used to live here, where it applied to both columns at once.
        The panel is full-bleed now and must reach the top and bottom edges, and
        the chat still wants the same breathing room it always had, so the two
        columns no longer agree about it and the padding cannot be shared. */}
    <div ref={containerRef} className="relative flex flex-1 min-h-0 overflow-hidden">
      <motion.div
        animate={{ width: activePanel ? `calc(${panelPct}% - 0.5rem)` : 0, opacity: activePanel ? 1 : 0 }}
        transition={{ duration: isDragging ? 0 : 0.25, ease: "easeInOut" }}
        // z-30 keeps the panel column above the chat column. It used to be
        // stated in terms of clearing the welcome tour at z-20; that overlay is
        // gone, but the rail (z-[80]) and modals (z-100) still sit above this.
        className="relative z-30 min-h-0 overflow-hidden shrink-0 flex flex-col"
        aria-hidden={!activePanel}
      >
        {/* ⚠️ THE PANEL IS NOT A CARD ANY MORE. It was `rounded-xl border
            border-slate/20 bg-paper shadow-sm` inset from every edge, and the
            "Prev panel"/"Next panel" gutter row sat above it in a strip of page
            ground. It is one flush plane now: full height, no radius, no shadow,
            running from the rail's edge (RAIL_GUTTER_REM is 0) to the splitter.
            Back/forward moved INSIDE it and is two floating circles at its
            bottom-left corner now — see PanelNavDock.

            The one line it does carry is `border-r`, closing the right edge
            against the splitter, and it MATCHES THE RAIL'S `border-r
            border-slate/20` on purpose: rail │ panel │ chat then reads as three
            planes with the same hairline between them rather than one edge
            drawn two different ways.

            ⚠️ IT IS A BORDER AND NOT A SHADOW, AND THAT IS A DARK-MODE
            DECISION, NOT A TASTE ONE. Measured at this edge: a shadow is
            black over `sand`, and in dark `sand` is #0b0a0e — there is no room
            left underneath it. Even 16% black moves it 0.56 ΔL* in dark against
            13.01 in light, so a shadow would draw a crisp edge in light and
            NOTHING in the theme that ships by default. `slate` is a themed
            token, so the same border class is a darker line in light (9.9 ΔL*
            below paper) and a LIGHTER one in dark (12.8 above it). Two lesser
            reasons: this motion.div is `overflow-hidden`, so a shadow on this
            child would be clipped and would have to move up to the animated
            container; and it would bleed into the 16px splitter and muddy the
            grip sitting in it.

            The value step (paper over sand) is the BACKUP for this edge now
            rather than the whole of it, which is what let `sand` lighten
            afterwards — the step is down to 2.2 ΔL*. ⚠️ REMOVE THIS BORDER AND
            THAT STEP IS LOAD-BEARING AGAIN AT 2.2, WHICH IS NOT ENOUGH; `sand`
            would have to go back down to ~88 with it. */}
        <div className="flex-1 min-h-0 overflow-hidden bg-paper border-r border-slate/20">
          <ContextPanel onClose={closePanel} />
        </div>
      </motion.div>
      {activePanel ? (
        <div
          onMouseDown={handleMouseDown}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel"
          className="shrink-0 w-4 flex items-center justify-center cursor-col-resize group relative z-30"
        >
          <motion.div
            animate={{
              opacity: isDragging ? [0.9, 1, 0.9] : 0.6,
              backgroundPositionY: ["0%", "200%"],
            }}
            whileHover={!isDragging ? { opacity: 0.85 } : undefined}
            transition={{
              opacity: isDragging
                ? { duration: 1.4, repeat: Infinity, ease: "easeInOut" }
                : { duration: 0.25, ease: "easeOut" },
              backgroundPositionY: { duration: 3.5, repeat: Infinity, ease: "linear" },
            }}
            style={{
              background:
                "linear-gradient(180deg, var(--color-plum) 0%, var(--color-apricot) 25%, var(--color-grape) 50%, var(--color-apricot) 75%, var(--color-plum) 100%)",
              backgroundSize: "100% 300%",
              boxShadow: isDragging
                ? "0 0 10px rgba(121, 93, 165, 0.35), 0 0 18px rgba(244, 167, 152, 0.15)"
                : undefined,
            }}
            className={[
              "rounded-full transition-[width,height] duration-200 ease-out",
              isDragging ? "w-[5px] h-8" : "w-[3px] h-10",
            ].join(" ")}
          />
        </div>
      ) : null}
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden pt-3 pb-3">
        {/* Same gutter row for the chat: "Chatting with: X" above the border rather
            than floating over the first message, centered on the column to match the
            composer below it. Collapses on its own when there's no scope chip. The
            mb-1 (both rows carry it, so the two borders stay level) is what keeps
            the pill off the border — the space above it is just the shell's pt-3. */}
        <div className="shrink-0 h-6 mb-1 flex items-center justify-center px-2 empty:hidden">
          <ChatContextChip />
        </div>
        {/* ⚠️ NO CARD ON THE CHAT, DELIBERATELY — IT IS THE GROUND, NOT A PANEL.
            Chat paints bg-sand, the sunken step of the ramp and the same colour
            as the page behind everything, and carries no border, no radius and
            no shadow. So with every panel closed the workspace is one unbroken
            near-black surface — the /start onboarding conversation's look — and
            the card treatment (the border, the lift, the lighter paper) is left
            to mean "a panel is open" and nothing else.

            ⚠️ THE COMPOSER'S STICKY FOOTER PAINTS THE SAME COLOUR, in
            PersistentChatPanel. It has to be opaque or messages scroll visibly
            under the input. Change one, change both. */}
        <div className="flex-1 min-h-0 overflow-hidden bg-sand">
          <PersistentChatPanel />
        </div>
      </div>

      {/* Back / forward for the whole workspace, floating at the container's
          bottom-left. It renders nothing at all unless the trail has somewhere to
          go, which is most screens.

          ⚠️ IT IS ANCHORED HERE RATHER THAN INSIDE THE PANEL, and the corner is
          the same either way: the panel column starts at this container's left
          edge, so while a panel is open the dock lands exactly where it always
          did. What changed is that it no longer vanishes when the panel closes —
          the trail covers chat switches now, so there is history to walk with
          every panel shut. With no panel open this corner is the chat column's,
          and the composer is `max-w-2xl mx-auto`, so it stays clear of it. */}
      <PanelNavDock />

      {/* ⚠️ THE FIRST-RUN TOUR USED TO BE AN OVERLAY HERE, AT z-20, COVERING THIS
          WHOLE CONTAINER. It is the chat now — a real conversation titled
          "Welcome tutorial" whose scripted half renders above the messages in
          the same scroll container (see PersistentChatPanel's `prelude`). That is
          why panels no longer need to open OVER anything: they open beside it,
          exactly as they do for every other conversation, which is the entire
          reason the walkthrough can ask someone to go and look at one. */}
    </div>
    </CurrencyProvider>
  );
}
