"use client";

import dynamic from "next/dynamic";
import { XMarkIcon } from "@heroicons/react/24/outline";

const CampaignsPanel = dynamic(() => import("./panels/CampaignsPanel"));
const AnalyticsPanel = dynamic(() => import("./panels/AnalyticsPanel"));
const AssetsPanel = dynamic(() => import("./panels/AssetsPanel"));
const CanvasPanel = dynamic(() => import("./panels/CanvasPanel"));
const BrandKitPanel = dynamic(() => import("./panels/BrandKitPanel"));
const SettingsPanel = dynamic(() => import("./panels/SettingsPanel"));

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
      {panel === "campaigns" && <CampaignsPanel campaignId={panelData?.campaignId} />}
      {panel === "analytics" && <AnalyticsPanel />}
      {panel === "assets" && <AssetsPanel />}
      {panel === "canvas" && <CanvasPanel />}
      {panel === "brandkit" && <BrandKitPanel />}
      {panel === "settings" && <SettingsPanel />}
    </div>
  );
}
