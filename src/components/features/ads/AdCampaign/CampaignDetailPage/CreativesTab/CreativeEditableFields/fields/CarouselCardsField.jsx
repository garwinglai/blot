"use client";

import { useMemo, useState } from "react";
import { PhotoIcon, TrashIcon, ArrowUpIcon, ArrowDownIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks/brand";
import { MIN_CAROUSEL_CARDS, MAX_CAROUSEL_CARDS } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";
import AssetPickerModal from "./AssetPickerModal";
import ThumbImage from "./ThumbImage";

/**
 * Carousel cards editor. Each card = image + headline + optional description
 * (per-card copy; the shared primary text stays on PrimaryTextField). Add /
 * remove / reorder produce a new cards[] and PATCH row_key="cards" through the
 * same debounced saver every other field uses. Meta needs 2–10 cards; below 2
 * image-bearing cards the ad can't complete (surfaced as a hint).
 */
export default function CarouselCardsField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const { rawAssets } = useAssets();
  const [pickerFor, setPickerFor] = useState(null); // card index being (re)imaged, or null

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "cards",
    currentValue: creative.cards || [],
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("cards", Array.isArray(v) ? v : []),
  });

  const cards = Array.isArray(value) ? value : [];
  const assetById = useMemo(() => {
    const m = {};
    for (const a of rawAssets || []) m[a.id] = a;
    return m;
  }, [rawAssets]);

  const update = (nextCards) => onChange(nextCards);
  const patchCard = (i, patch) => update(cards.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  const addCard = () => {
    if (cards.length < MAX_CAROUSEL_CARDS) update([...cards, { asset_id: null, headline: null, description: null }]);
  };
  const removeCard = (i) => update(cards.filter((_, idx) => idx !== i));
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= cards.length) return;
    const next = [...cards];
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };

  const withImage = cards.filter((c) => c?.asset_id).length;

  return (
    <>
      <FieldShell
        label="Carousel cards"
        as="div"
        required
        saving={saving}
        error={error}
        hint={`${cards.length}/${MAX_CAROUSEL_CARDS}`}
      >
        <div className="space-y-2.5">
          {cards.map((card, i) => (
            <CardRow
              key={i}
              index={i}
              card={card}
              asset={card.asset_id ? assetById[card.asset_id] : null}
              total={cards.length}
              onPickImage={() => setPickerFor(i)}
              onHeadline={(t) => patchCard(i, { headline: t || null })}
              onDescription={(t) => patchCard(i, { description: t || null })}
              onRemove={() => removeCard(i)}
              onMoveUp={() => move(i, -1)}
              onMoveDown={() => move(i, 1)}
            />
          ))}

          {cards.length < MAX_CAROUSEL_CARDS && (
            <button
              type="button"
              onClick={addCard}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-md border border-dashed border-slate/30 text-[11px] font-medium text-slate hover:border-plum/40 hover:text-plum transition-colors"
            >
              <PlusIcon className="w-3.5 h-3.5" /> Add card
            </button>
          )}

          {withImage < MIN_CAROUSEL_CARDS && (
            <p className="text-[10px] text-slate/60">
              Add at least {MIN_CAROUSEL_CARDS} cards with an image to run this carousel.
            </p>
          )}
        </div>
      </FieldShell>

      {pickerFor != null && (
        <AssetPickerModal
          isOpen={pickerFor != null}
          onClose={() => setPickerFor(null)}
          onSelect={(assetId) => {
            patchCard(pickerFor, { asset_id: assetId });
            setPickerFor(null);
          }}
          selectedId={cards[pickerFor]?.asset_id || null}
        />
      )}
    </>
  );
}

/** One card row: image thumb (opens the picker) + headline/description + reorder/remove. */
function CardRow({ index, card, asset, total, onPickImage, onHeadline, onDescription, onRemove, onMoveUp, onMoveDown }) {
  const isVideo = (asset?.mime_type || "").startsWith("video/");
  return (
    <div className="flex gap-2.5 p-2 rounded-md border border-slate/20 bg-card">
      <button
        type="button"
        onClick={onPickImage}
        aria-label={asset ? "Change card image" : "Add card image"}
        className="shrink-0 w-16 h-16 rounded-md border border-slate/25 overflow-hidden bg-paper flex items-center justify-center text-slate/50 hover:border-plum/40 transition-colors"
      >
        {asset?.url ? (
          <ThumbImage src={asset.url} isVideo={isVideo} />
        ) : (
          <PhotoIcon className="w-5 h-5" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-medium text-slate/60">Card {index + 1}</span>
          <div className="ml-auto flex items-center gap-0.5">
            <IconBtn label="Move up" disabled={index === 0} onClick={onMoveUp}><ArrowUpIcon className="w-3 h-3" /></IconBtn>
            <IconBtn label="Move down" disabled={index === total - 1} onClick={onMoveDown}><ArrowDownIcon className="w-3 h-3" /></IconBtn>
            <IconBtn label="Remove card" onClick={onRemove}><TrashIcon className="w-3 h-3" /></IconBtn>
          </div>
        </div>
        <input
          type="text"
          value={card.headline || ""}
          onChange={(e) => onHeadline(e.target.value)}
          maxLength={META_LIMITS.headline.api_max}
          placeholder="Card headline"
          className="w-full text-[12px] px-2.5 py-1.5 rounded-md border border-slate/25 bg-paper text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
        />
        <input
          type="text"
          value={card.description || ""}
          onChange={(e) => onDescription(e.target.value)}
          placeholder="Description (optional)"
          className="w-full text-[11px] px-2.5 py-1.5 rounded-md border border-slate/25 bg-paper text-slate focus:outline-none focus:ring-2 focus:ring-plum/30"
        />
      </div>
    </div>
  );
}

function IconBtn({ label, onClick, disabled = false, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="p-1 rounded text-slate/60 hover:text-ink hover:bg-slate/10 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
    >
      {children}
    </button>
  );
}
