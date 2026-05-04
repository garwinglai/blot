"use client";

import { useRef, useState } from "react";
import { useCampaignPlan } from "@/hooks/campaign";
import { useCreatives } from "@/hooks/plan";
import { useAssets } from "@/hooks/brand";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import AdSetSection from "./AdSetSection";
import AssetsRail from "./AssetsRail";

/**
 * Creatives step (post-approve, pre-launch). Splits into:
 *   - Left 3/4: list of ad sets from plan_data.audience.ad_sets, each with
 *     angle rows. Drag an asset onto an angle's `+` slot to assign it.
 *   - Right 1/4: AssetsRail — uploaded assets, native HTML5 drag.
 *
 * MVP scope: deterministic angle names (ANGLE_TYPES), one shared experiment
 * per angle across all ad sets, no editable copy. Ad-set scoping is stored
 * on each generated_ads row in metadata.ad_set_id_local.
 */
export default function CreativesTab({ campaign }) {
  const fileInputRef = useRef(null);
  const { plan } = useCampaignPlan(campaign?.id);
  const { experiments, generatedAds, isLoading, mutate, assign, unassign } = useCreatives(plan?.id);
  const { assets, isLoading: assetsLoading, uploadFile, refetch } = useAssets();
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState(null);

  async function handleRegenerate() {
    if (!plan?.id) return;
    setRegenError(null);
    setRegenerating(true);
    try {
      const res = await fetch(`/api/plans/${plan.id}/approve`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && !data?.experiments) {
        throw new Error(data?.error || `Regeneration failed (${res.status})`);
      }
      await mutate();
    } catch (err) {
      setRegenError(err.message || "Regeneration failed");
    } finally {
      setRegenerating(false);
    }
  }

  // Read ad sets through the same normalizer push.js uses so the
  // ad_set_id_local values match end-to-end (UI ↔ Meta routing).
  const campaigns = getCampaignsFromPlan(plan?.plan_data || null);
  const adSets = campaigns.flatMap((c) => c.ad_sets || []);

  function handleDragStart(e, asset) {
    if (!asset?.url) return;
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData(
      "application/x-blot-asset",
      JSON.stringify({ id: asset.id, url: asset.url, name: asset.name }),
    );
  }

  async function handleUploadClick() {
    fileInputRef.current?.click();
  }

  async function handleFileChange(e) {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      try { await uploadFile(file); } catch (err) { console.error("Upload failed:", err.message); }
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
    refetch();
  }

  if (isLoading) {
    return <p className="text-[13px] text-slate/60 p-6">Loading creatives…</p>;
  }

  if (adSets.length === 0) {
    return (
      <p className="text-[13px] text-apricot p-6">
        Plan is missing ad set structure. Re-run plan generation.
      </p>
    );
  }

  const noExperiments = experiments.length === 0;

  return (
    <div className="grid grid-cols-4 gap-0 h-full min-h-0">
      <div className="col-span-3 overflow-y-auto pr-3 pb-6 space-y-3">
        <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFileChange} />
        <div className="mb-1 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Pick your ad images</h2>
            <p className="text-[12px] text-slate/70">Drag assets from the right onto each angle.</p>
            {regenError && <p className="text-[11px] text-apricot mt-1">{regenError}</p>}
          </div>
          {noExperiments && (
            <button
              type="button"
              onClick={handleRegenerate}
              disabled={regenerating}
              className="text-[12px] text-plum bg-plum/10 hover:bg-plum/15 px-3 py-1.5 rounded-md disabled:opacity-50"
            >
              {regenerating ? "Generating…" : "Generate angles"}
            </button>
          )}
        </div>
        {adSets.map((adSet) => (
          <AdSetSection
            key={adSet.ad_set_id_local || adSet.role}
            adSet={adSet}
            experiments={experiments}
            generatedAds={generatedAds}
            onAssign={assign}
            onUnassign={unassign}
          />
        ))}
      </div>
      <div className="col-span-1 min-h-0">
        <AssetsRail
          assets={assets}
          isLoading={assetsLoading}
          onUploadClick={handleUploadClick}
          onAssetDragStart={handleDragStart}
        />
      </div>
    </div>
  );
}
