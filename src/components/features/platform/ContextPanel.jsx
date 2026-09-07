"use client";

import { Component, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { XMarkIcon, ArrowPathIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { PANEL_LOADERS } from "./panelWarmup";
import { SkeletonBar, SkeletonRows } from "@/components/ui";

// What shows for the beat between clicking a panel and its chunk arriving.
//
// ⚠️ THE NAME IS KNOWN BEFORE THE CODE IS. This drew a grey bar where the title
// goes, so clicking "Research" gave no confirmation that Research was what was
// opening until the chunk landed. The title comes from the click, not the
// module, so it paints on the first frame and the panel's own <h2> replaces an
// identical line — no swap, no shift.
function PanelSkeleton({ title }) {
  return (
    <div className="h-full flex flex-col p-3" role="status" aria-label={`Loading ${title}`}>
      <h2 className="text-lg font-semibold text-ink mb-3 pl-1 pr-10 min-h-[28px]">{title}</h2>
      <SkeletonBar className="h-8 w-full mb-3" />
      <SkeletonRows rows={6} label={`Loading ${title}`} className="flex-1" />
    </div>
  );
}

// Wrap each dynamic import with a one-shot retry. ChunkLoadError is usually
// transient — the second fetch typically succeeds (stale dev HMR chunk, brief
// network blip, or post-deploy chunk rename mid-session). Without this, a
// single missed chunk takes down the whole panel.
function importWithRetry(loader) {
  return () =>
    loader().catch((err) => {
      if (err?.name === "ChunkLoadError") {
        return new Promise((resolve, reject) => {
          setTimeout(() => loader().then(resolve).catch(reject), 400);
        });
      }
      throw err;
    });
}

// ⚠️ THE LOADERS COME FROM panelWarmup, NOT FROM AN import() WRITTEN HERE. The
// rail warms a panel on hover by calling the same function object, so keeping one
// registry is what guarantees the hover and the click resolve to the same chunk.
// A second `() => import(…)` of the same path would still work today and would
// silently stop matching the day a panel file moves.
const CampaignsPanel = dynamic(importWithRetry(PANEL_LOADERS.campaigns), { loading: () => <PanelSkeleton title="Campaigns" /> });
const ResearchPanel = dynamic(importWithRetry(PANEL_LOADERS.research), { loading: () => <PanelSkeleton title="Competitor ads" /> });
const ProductsPanel = dynamic(importWithRetry(PANEL_LOADERS.products), { loading: () => <PanelSkeleton title="Products" /> });
const CreativesPanel = dynamic(importWithRetry(PANEL_LOADERS.assets), { loading: () => <PanelSkeleton title="Creatives" /> });
const BrandKitPanel = dynamic(importWithRetry(PANEL_LOADERS.brandkit), { loading: () => <PanelSkeleton title="Brand Kit" /> });
const LandingPanel = dynamic(importWithRetry(PANEL_LOADERS.landing), { loading: () => <PanelSkeleton title="Landing Page" /> });
const IntegrationsPanel = dynamic(importWithRetry(PANEL_LOADERS.integrations), { loading: () => <PanelSkeleton title="Integrations" /> });
const SettingsPanel = dynamic(importWithRetry(PANEL_LOADERS.settings), { loading: () => <PanelSkeleton title="Settings" /> });
const DocsPanel = dynamic(importWithRetry(PANEL_LOADERS.docs), { loading: () => <PanelSkeleton title="Guides" /> });

// Error boundary scoped to a single panel layer. If a panel's chunk + retry
// both fail, that layer shows a recoverable fallback instead of crashing the
// whole workspace. We auto-reload once for ChunkLoadError (sessionStorage flag
// prevents reload loops), then fall back to a manual Reload button.
class PanelErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    if (typeof window === "undefined") return;
    const isChunkError = error?.name === "ChunkLoadError";
    const alreadyReloaded = sessionStorage.getItem("panel-chunk-reload");
    if (isChunkError && !alreadyReloaded) {
      sessionStorage.setItem("panel-chunk-reload", String(Date.now()));
      window.location.reload();
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.panel !== this.props.panel && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
          <ExclamationTriangleIcon className="w-6 h-6 text-amber-deep" />
          <div>
            <p className="text-[13px] font-medium text-ink">Couldn&apos;t load this panel</p>
            <p className="text-[12px] text-slate mt-0.5 max-w-xs">
              The panel chunk failed to load. This usually clears with a reload.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              sessionStorage.removeItem("panel-chunk-reload");
              window.location.reload();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-coal text-white text-[12px] font-medium hover:bg-coal/90 transition-colors"
          >
            <ArrowPathIcon className="w-3.5 h-3.5" />
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function renderPersistentPanel(id, data) {
  switch (id) {
    case "campaigns":
      return (
        <CampaignsPanel
          campaignId={data?.campaignId}
          tab={data?.tab}
          listTab={data?.listTab}
          draftView={!!data?.draftView}
          create={data?.create}
        />
      );
    case "research":
      return <ResearchPanel />;
    case "products":
      return <ProductsPanel />;
    case "assets":
      // The panel id stays "assets"; only the name is "Creatives". See CreativesPanel.
      return <CreativesPanel panelData={data} />;
    case "brandkit":
      return <BrandKitPanel panelData={data} />;
    case "landing":
      return <LandingPanel panelData={data} />;
    default:
      return null;
  }
}

export default function ContextPanel({ onClose }) {
  const { activePanel, openedPanels, panelDataByPanel } = useWorkspace();

  // Re-show relayout. Persistent panels are hidden via display:none and kept mounted
  // (warm, no refetch). A panel hidden while its nested independent-scroll grid (the
  // report tab's two columns use lg:h-full inside a min-h-0 grid) can keep the
  // collapsed height it computed while hidden — the tab renders "funky" on reopen
  // until a manual refresh forces a fresh layout pass. Toggling the just-shown layer's
  // display off→on invalidates layout so the browser recomputes it correctly, without
  // remounting or refetching. Scoped to the active layer, one frame, no visible flicker.
  const activeLayerRef = useRef(null);
  useEffect(() => {
    const el = activeLayerRef.current;
    if (!el || typeof window === "undefined") return undefined;
    const raf = window.requestAnimationFrame(() => {
      el.style.display = "none";
      void el.offsetHeight; // force reflow while hidden
      el.style.display = "block"; // matches the inline style React set for the active layer
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activePanel]);

  return (
    <div className="h-full flex flex-col bg-paper overflow-hidden">
      {/* ⚠️ NO ROW AT THE TOP FOR BACK/FORWARD ANY MORE. It was a 28px strip here
          (and a gutter row in WorkspaceShell before that), which every panel paid
          for in height whether or not the stack had anywhere to go. The two
          controls float over the content at the bottom-left corner now — see
          PanelNavDock, which WorkspaceShell renders over this column. Which is
          also why panel content starts at the very top edge again. */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
      <button
        type="button"
        onClick={onClose}
        className="absolute top-3 right-3 z-10 p-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
        aria-label="Close panel"
      >
        <XMarkIcon className="w-5 h-5" />
      </button>

      {/* Persistent sidebar panels — mounted once opened, visibility toggled.
          Each layer fills the container; only the active layer is displayed. */}
      {openedPanels.map((id) => {
        const isActive = activePanel === id;
        return (
          <div
            key={id}
            ref={isActive ? activeLayerRef : null}
            className="absolute inset-0"
            style={{ display: isActive ? "block" : "none" }}
            aria-hidden={!isActive}
          >
            <PanelErrorBoundary panel={id}>
              {renderPersistentPanel(id, panelDataByPanel[id])}
            </PanelErrorBoundary>
          </div>
        );
      })}

      {/* Non-persistent panels — chat-card / deep-link openers, plus the
          Integrations rail row. Mount only while active, unmount on close. */}
      {activePanel === "integrations" && (
        <div className="absolute inset-0">
          <PanelErrorBoundary panel="integrations">
            <IntegrationsPanel />
          </PanelErrorBoundary>
        </div>
      )}

      {activePanel === "settings" && (
        <div className="absolute inset-0">
          <PanelErrorBoundary panel="settings">
            <SettingsPanel />
          </PanelErrorBoundary>
        </div>
      )}

      {activePanel === "docs" && (
        <div className="absolute inset-0">
          <PanelErrorBoundary panel="docs">
            <DocsPanel />
          </PanelErrorBoundary>
        </div>
      )}

      {/* ⚠️ THE BACK/FORWARD DOCK MOVED OUT OF HERE, to WorkspaceShell. It was
          `absolute` inside this box, which was right while the trail was the
          panel stack — no panel, nothing to walk. The trail covers the chat and
          each panel's own actions now, so a closed panel is a place you can step
          back from and the dock has to outlive this component. It still lands in
          the same corner: the workspace container's bottom-left IS this box's
          bottom-left while a panel is open. See PanelNavDock. */}
      </div>
    </div>
  );
}
