"use client";

import { Component } from "react";
import dynamic from "next/dynamic";
import { XMarkIcon, ArrowPathIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";

function PanelSkeleton() {
  return (
    <div className="h-full flex flex-col p-3 animate-pulse">
      <div className="h-5 w-32 bg-slate/10 rounded mb-4" />
      <div className="h-8 w-full bg-slate/10 rounded mb-3" />
      <div className="flex-1 bg-slate/5 rounded" />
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

const CampaignsPanel = dynamic(importWithRetry(() => import("./panels/CampaignsPanel")), { loading: () => <PanelSkeleton /> });
const ProductsPanel = dynamic(importWithRetry(() => import("./panels/ProductsPanel")), { loading: () => <PanelSkeleton /> });
const AssetsPanel = dynamic(importWithRetry(() => import("./panels/AssetsPanel")), { loading: () => <PanelSkeleton /> });
const BrandKitPanel = dynamic(importWithRetry(() => import("./panels/BrandKitPanel")), { loading: () => <PanelSkeleton /> });
const DefaultsPanel = dynamic(importWithRetry(() => import("./panels/DefaultsPanel")), { loading: () => <PanelSkeleton /> });
const SettingsPanel = dynamic(importWithRetry(() => import("./panels/SettingsPanel")), { loading: () => <PanelSkeleton /> });

// Error boundary scoped to the panel slot. If both the import + retry fail,
// the panel shows a recoverable fallback instead of crashing the entire
// PlatformLayout. We auto-reload once for ChunkLoadError (sessionStorage flag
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

  // Reset when the active panel changes — the user picking a different panel
  // is itself a "retry" signal, and rendering the old error state for a new
  // panel would be confusing.
  componentDidUpdate(prevProps) {
    if (prevProps.panel !== this.props.panel && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
          <ExclamationTriangleIcon className="w-6 h-6 text-amber-500" />
          <div>
            <p className="text-[13px] font-medium text-ink">Couldn&apos;t load this panel</p>
            <p className="text-[12px] text-slate/65 mt-0.5 max-w-xs">
              The panel chunk failed to load. This usually clears with a reload.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              sessionStorage.removeItem("panel-chunk-reload");
              window.location.reload();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink text-white text-[12px] font-medium hover:bg-ink/90 transition-colors"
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

export default function ContextPanel({ panel, panelData, onClose }) {
  return (
    <div className="h-full flex flex-col relative bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={onClose}
        className="absolute top-3 right-3 z-10 p-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
      >
        <XMarkIcon className="w-5 h-5" />
      </button>
      <PanelErrorBoundary panel={panel}>
        {panel === "campaigns" && <CampaignsPanel campaignId={panelData?.campaignId} />}
        {panel === "products" && <ProductsPanel />}
        {panel === "assets" && <AssetsPanel panelData={panelData} />}
        {panel === "brandkit" && <BrandKitPanel />}
        {panel === "defaults" && <DefaultsPanel />}
        {panel === "settings" && <SettingsPanel />}
      </PanelErrorBoundary>
    </div>
  );
}
