"use client";

import { useEffect, useState } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";
import { useMetaPixels } from "@/hooks/integrations/useMetaPixels";

// Pixel editor — picks which connected Meta pixel the campaign uses. The
// pixel is an account-level choice: saving POSTs to the select-pixel
// endpoint (validates against live Meta + writes user_integrations), then
// onSave mirrors the id into the plan so the brief's display updates.
const STATUS_LABEL = { active: "Active", stale: "Stale", cold_start: "Cold start" };

export default function PixelEditor({ isOpen, onClose, currentPixelId, onSave }) {
  const { pixels, loading, error, refresh } = useMetaPixels(isOpen);
  const [selected, setSelected] = useState(currentPixelId || null);

  useEffect(() => {
    if (isOpen) setSelected(currentPixelId || null);
  }, [isOpen, currentPixelId]);

  const handleSave = async () => {
    const res = await fetch("/api/integrations/meta/select-pixel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pixelId: selected }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.error || "Couldn't save pixel. Try again.");
    }
    await onSave?.(selected);
  };

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Pixel"
      description="The Meta pixel that tracks conversions for this campaign."
      onSave={handleSave}
      canSave={!!selected && selected !== currentPixelId}
    >
      {loading && pixels.length === 0 ? (
        <p className="text-[12px] text-slate py-2">Loading pixels…</p>
      ) : error ? (
        <p className="text-[12px] text-apricot py-2">{error}</p>
      ) : pixels.length === 0 ? (
        <p className="text-[12px] text-slate py-2 leading-relaxed">
          No pixels found on your ad account. Create one in Meta Events Manager, then refresh.
        </p>
      ) : (
        pixels.map((p) => (
          <RadioCard
            key={p.id}
            selected={selected === p.id}
            onSelect={() => setSelected(p.id)}
            title={p.name}
            description={p.id}
            meta={STATUS_LABEL[p.status] || null}
          />
        ))
      )}
      <button
        type="button"
        onClick={() => refresh()}
        className="inline-flex items-center gap-1 text-[11px] text-slate/60 hover:text-ink/70 transition-colors"
      >
        <ArrowPathIcon className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
        Refresh
      </button>
    </PlanFieldModal>
  );
}
