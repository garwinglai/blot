"use client";

import { useState, useEffect, useRef } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import HomeAssetsPanel from "@/components/features/home/HomeAssetsPanel";

export default function AssetsPanel({ panelData }) {
  const [localTab, setLocalTab] = useState(panelData?.tab ?? null);
  const prevTab = useRef(panelData?.tab);

  // Sync from parent when panelData.tab actually changes
  useEffect(() => {
    if (panelData?.tab !== prevTab.current) {
      prevTab.current = panelData?.tab;
      setLocalTab(panelData?.tab ?? null);
    }
  }, [panelData]);

  const showProducts = localTab === "products";

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center gap-2 mb-3 px-1">
        {showProducts && (
          <button type="button" onClick={() => setLocalTab(null)} className="p-1 rounded hover:bg-slate/10 transition-colors">
            <ArrowLeftIcon className="w-4 h-4 text-slate" />
          </button>
        )}
        <h2 className="text-lg font-semibold text-ink">{showProducts ? "Products" : "Assets"}</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <HomeAssetsPanel
          highlightUpload={panelData?.fromChecklist}
          showProducts={showProducts}
          onShowProducts={() => setLocalTab("products")}
          onBackToAssets={() => setLocalTab(null)}
        />
      </div>
    </div>
  );
}
