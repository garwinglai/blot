"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import ChatContextChip from "@/app/(platform)/ChatContextChip";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { useMetaAccounts } from "@/hooks";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { PLAN_PANEL_PX } from "@/components/features/ads/AdCampaign/CampaignDetailPage/adPaneMetrics";
import ContextPanel from "./ContextPanel";
import PanelNavDock from "./PanelNavDock";
import PersistentChatPanel from "./PersistentChatPanel";

const MIN_PANEL_PCT = 20;
const MAX_PANEL_PCT = 80;
// One open width for every panel, an even split with chat, so opening panels in
// a row does not move the app under the reader. The splitter adjusts it.
//
// The pixel floors below still apply, so a narrow window gives the panel its
// minimum rather than a strict half.
const DEFAULT_PANEL_PCT = 50;
// A campaign opens wider: its builder runs a rail, a form and an ad preview side by
// side. The width comes from what that pane needs (PLAN_PANEL_PX, added up from its
// own parts in adPaneMetrics) rather than a share of the window, so the panel is
// just wide enough to draw the ad at full size and no wider — a wide monitor spends
// the surplus on the chat instead of on a panel with air down the middle.
//
// The share below is the ceiling for a window too narrow for all of it. Chat keeps
// the remaining 30%, which still reads — below that it would be a column of two
// words, and the preview scaling down is the better trade.
const PLAN_PANEL_MAX_PCT = 70;
// The panel column renders at `calc(pct% - 0.5rem)`, so a pixel target has to
// carry that gap or it lands 8px short.
const PANEL_GAP_PX = 8;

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

// A campaign panel's opening width, as a percentage of the current container:
// what the ad pane needs, or the ceiling share, whichever is less. Before the
// container has measured, the share — it's the answer on a laptop anyway.
function planPanelPct(containerWidth) {
  if (!containerWidth) return PLAN_PANEL_MAX_PCT;
  const needs = ((PLAN_PANEL_PX + PANEL_GAP_PX) / containerWidth) * 100;
  return Math.min(PLAN_PANEL_MAX_PCT, needs);
}

export default function WorkspaceShell() {
  const { activePanel, panelData, closePanel } = useWorkspace();
  const { accounts } = useMetaAccounts();
  const containerRef = useRef(null);
  const [panelPct, setPanelPct] = useState(DEFAULT_PANEL_PCT);
  const [isDragging, setIsDragging] = useState(false);
  const showsPlan = activePanel === "campaigns" && Boolean(panelData?.campaignId);

  // Snap back to the default width every time the active panel changes, or the
  // Campaigns panel moves between its list and a campaign's plan, so a panel dragged
  // wider doesn't hand its width to the next one opened. Moving between two plans, or
  // dragging the splitter mid-session, doesn't get clobbered.
  useEffect(() => {
    if (!activePanel) return;
    const width = containerRef.current?.getBoundingClientRect().width;
    const minPct = minPanelPct(width, activePanel);
    const openPct = showsPlan ? planPanelPct(width) : DEFAULT_PANEL_PCT;
    setPanelPct(Math.min(MAX_PANEL_PCT, Math.max(minPct, openPct)));
  }, [activePanel, showsPlan]);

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
  // No horizontal padding: the rail column owns the gutter on the left
  // (RAIL_GUTTER_REM), so the workspace spans the width beside it.
  // ⚠️ The currency floor for the whole workspace, and the only one the chat
  // column gets. Approval cards render inside PersistentChatPanel, outside the
  // campaign panels' providers. Without this, useMoney() falls back to "USD" and
  // prints a euro budget as dollars with no error.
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
    {/* No vertical padding on the container. The panel is full-bleed top to
        bottom, so the chat column carries its own pt-3/pb-3. */}
    <div ref={containerRef} className="relative flex flex-1 min-h-0 overflow-hidden">
      <motion.div
        animate={{ width: activePanel ? `calc(${panelPct}% - 0.5rem)` : 0, opacity: activePanel ? 1 : 0 }}
        transition={{ duration: isDragging ? 0 : 0.25, ease: "easeInOut" }}
        // z-30 keeps the panel column above the chat column. The rail (z-[80])
        // and modals (z-100) sit above this.
        className="relative z-30 min-h-0 overflow-hidden shrink-0 flex flex-col"
        aria-hidden={!activePanel}
      >
        {/* The panel is one flush plane: full height, no radius, no shadow,
            from the rail's edge to the splitter. Its `border-r border-slate/20`
            matches the rail's, so rail, panel and chat share one hairline.

            ⚠️ A border, not a shadow, for dark mode. A black shadow over dark
            `sand` is invisible, while `slate` is a themed token that draws a
            line in both themes. A shadow would also be clipped by this
            overflow-hidden motion.div.

            ⚠️ Removing this border leaves the paper-over-sand value step as the
            only edge, and that step is too small on its own. */}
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
        {/* Same gutter row for the chat: "Blot sees: X" above the border rather
            than floating over the first message, centered on the column to match the
            composer below it. Collapses on its own when there's no scope chip. The
            mb-1 (both rows carry it, so the two borders stay level) is what keeps
            the pill off the border — the space above it is just the shell's pt-3. */}
        <div className="shrink-0 h-6 mb-1 flex items-center justify-center px-2 empty:hidden">
          <ChatContextChip />
        </div>
        {/* No card on the chat: it is the ground. It paints bg-sand, the same as
            the page, with no border, radius or shadow, so the lighter paper and
            border mean "a panel is open" and nothing else.

            ⚠️ The composer's sticky footer in PersistentChatPanel paints the same
            colour and must stay opaque, or messages scroll visibly under the
            input. Change one, change both. */}
        <div className="flex-1 min-h-0 overflow-hidden bg-sand">
          <PersistentChatPanel />
        </div>
      </div>

      {/* Back / forward for the whole workspace, floating at the container's
          bottom-left. It renders nothing at all unless the trail has somewhere to
          go, which is most screens.

          ⚠️ Anchored here, not inside the panel, because the trail covers chat
          switches and must stay reachable with every panel shut. The panel column
          starts at this container's left edge, so the corner is the same when a
          panel is open. With none open, the composer is `max-w-2xl mx-auto`, so
          it stays clear of the dock. */}
      <PanelNavDock />
    </div>
    </CurrencyProvider>
  );
}
