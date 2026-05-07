"use client";

import dynamic from "next/dynamic";
import { XMarkIcon } from "@heroicons/react/24/outline";

function PanelSkeleton() {
  return (
    <div className="h-full flex flex-col p-3 animate-pulse">
      <div className="h-5 w-32 bg-slate/10 rounded mb-4" />
      <div className="h-8 w-full bg-slate/10 rounded mb-3" />
      <div className="flex-1 bg-slate/5 rounded" />
    </div>
  );
}

const CampaignsPanel = dynamic(() => import("./panels/CampaignsPanel"), { loading: () => <PanelSkeleton /> });
const ProductsPanel = dynamic(() => import("./panels/ProductsPanel"), { loading: () => <PanelSkeleton /> });
const AssetsPanel = dynamic(() => import("./panels/AssetsPanel"), { loading: () => <PanelSkeleton /> });
const BrandKitPanel = dynamic(() => import("./panels/BrandKitPanel"), { loading: () => <PanelSkeleton /> });
const AudiencesPanel = dynamic(() => import("./panels/AudiencesPanel"), { loading: () => <PanelSkeleton /> });
const SettingsPanel = dynamic(() => import("./panels/SettingsPanel"), { loading: () => <PanelSkeleton /> });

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
      {panel === "products" && <ProductsPanel />}
      {panel === "assets" && <AssetsPanel panelData={panelData} />}
      {panel === "brandkit" && <BrandKitPanel />}
      {panel === "audiences" && <AudiencesPanel />}
      {panel === "settings" && <SettingsPanel />}
    </div>
  );
}
