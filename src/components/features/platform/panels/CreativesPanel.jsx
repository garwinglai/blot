"use client";

import HomeAssetsPanel from "@/components/features/home/HomeAssetsPanel";
import CreativesTabs, { ASSETS_TAB_IDS } from "./CreativesTabs";
import AdTemplatesTab from "./AdTemplatesTab";

/**
 * Creatives — everything that goes INTO an ad, and the ads other people are
 * running.
 *
 * ⚠️ IT WAS "ASSETS" AND THE PANEL ID STILL IS. Only the name changed: an owner
 * uploading a product photo and an owner looking at a rival's ad are doing the
 * same job an hour apart, and they were two rows in the rail pretending to be
 * different places. `?panel=assets` still opens this, and the chat scope is
 * unchanged.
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
