"use client";

import HomeAssetsPanel from "@/components/features/home/HomeAssetsPanel";
import CreativesTabs, { ASSETS_TAB_IDS } from "./CreativesTabs";
import AdTemplatesTab from "./AdTemplatesTab";

/**
 * Creatives — everything that goes INTO an ad, and the ads other people are
 * running.
 *
 * The panel id is `assets`, so `?panel=assets` opens this. Only the on-screen
 * name is "Creatives".
 *
 * The third tab is a different panel — see CreativesTabs for why.
 */
export default function CreativesPanel({ panelData }) {
  const tab = ASSETS_TAB_IDS.has(panelData?.tab) ? panelData.tab : "mine";

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      {/* pr-9 keeps the row clear of the panel's close X (absolute top-3 right-3). */}
      <div className="mb-3 flex items-center gap-2 pl-1 pr-9">
        <CreativesTabs active={tab} />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {tab === "templates" ? (
          <AdTemplatesTab />
        ) : (
          <HomeAssetsPanel highlightUpload={panelData?.fromChecklist} />
        )}
      </div>
    </div>
  );
}
