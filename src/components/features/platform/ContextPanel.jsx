"use client";

import dynamic from "next/dynamic";
import { XMarkIcon } from "@heroicons/react/24/outline";

const CampaignsPanel = dynamic(() => import("./panels/CampaignsPanel"), { loading: () => <div className="h-full" />, ssr: false });
const ProductsPanel = dynamic(() => import("./panels/ProductsPanel"), { loading: () => <div className="h-full" />, ssr: false });
const AssetsPanel = dynamic(() => import("./panels/AssetsPanel"), { loading: () => <div className="h-full" />, ssr: false });
const BrandKitPanel = dynamic(() => import("./panels/BrandKitPanel"), { loading: () => <div className="h-full" />, ssr: false });
const SettingsPanel = dynamic(() => import("./panels/SettingsPanel"), { loading: () => <div className="h-full" />, ssr: false });
import PlanPanel from "./panels/PlanPanel";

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
      {panel === "settings" && <SettingsPanel />}
      {panel === "plan" && <PlanPanel planId={panelData?.planId} />}
    </div>
  );
}
