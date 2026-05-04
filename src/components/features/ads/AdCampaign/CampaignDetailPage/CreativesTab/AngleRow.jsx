"use client";

import { useState } from "react";
import { PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";

/**
 * One angle within an ad set. Renders the angle header and a row of
 * assigned image slots followed by a single empty `+` drop target — drop
 * onto the `+` to add another asset, click the X to remove an existing one.
 */
export default function AngleRow({
  angleName,
  experimentId,
  adSetIdLocal,
  assignedAds,
  onAssign,
  onUnassign,
}) {
  const [isOver, setIsOver] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleDrop(e) {
    e.preventDefault();
    setIsOver(false);
    if (busy) return;
    const payload = e.dataTransfer.getData("application/x-blot-asset");
    if (!payload) return;
    let asset;
    try { asset = JSON.parse(payload); } catch { return; }
    if (!asset?.url) return;
    setBusy(true);
    try {
      await onAssign({ experimentId, adSetIdLocal, assetId: asset.id, imageUrl: asset.url });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pl-4 py-2">
      <p className="text-[11px] text-slate/70 mb-1.5">Angle: <span className="text-ink">{angleName}</span></p>
      <div className="flex flex-wrap items-center gap-2">
        {assignedAds.map((ad) => (
          <AssignedSlot key={ad.id} ad={ad} onRemove={() => onUnassign(ad.id)} />
        ))}
        <DropSlot isOver={isOver} busy={busy}
          onDragOver={(e) => { e.preventDefault(); setIsOver(true); }}
          onDragLeave={() => setIsOver(false)}
          onDrop={handleDrop}
        />
      </div>
    </div>
  );
}

function AssignedSlot({ ad, onRemove }) {
  return (
    <div className="relative group w-16 h-16 rounded-md overflow-hidden border border-slate/20 bg-slate/5">
      <img src={ad.image_url} alt="" className="w-full h-full object-cover" />
      <button
        type="button"
        onClick={onRemove}
        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-ink/70 hover:bg-ink text-paper flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
        aria-label="Remove asset"
      >
        <XMarkIcon className="w-2.5 h-2.5" />
      </button>
    </div>
  );
}

function DropSlot({ isOver, busy, onDragOver, onDragLeave, onDrop }) {
  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`w-16 h-16 rounded-md border-2 border-dashed flex items-center justify-center transition-colors ${
        isOver ? "border-plum bg-plum/5" : busy ? "border-slate/20 bg-slate/5" : "border-slate/25 hover:border-plum/40"
      }`}
    >
      {busy ? (
        <div className="w-3 h-3 border-2 border-plum/60 border-t-transparent rounded-full animate-spin" />
      ) : (
        <PlusIcon className="w-4 h-4 text-slate/50" />
      )}
    </div>
  );
}
