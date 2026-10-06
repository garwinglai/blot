"use client";

import { useMemo, useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks/brand";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { MIN_CAROUSEL_CARDS, MAX_CAROUSEL_CARDS } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { useFieldSaver } from "../useFieldSaver";
import { useRegenPulse } from "../useRegenPulse";
import FieldShell from "./FieldShell";
import PreviewButton from "./PreviewButton";
import AssetPickerModal from "./AssetPickerModal";
import CarouselCardRow from "./CarouselCardRow";
import { IMAGE_KEY, regenerateMessage } from "../../CreativeStagedView/regenerateRequest";

/**
 * Carousel cards editor. Each card = image + headline + optional description
 * (per-card copy; the shared primary text stays on PrimaryTextField). Add /
 * remove / reorder produce a new cards[] and PATCH row_key="cards" through the
 * same debounced saver every other field uses. Meta needs 2–10 cards; below 2
 * image-bearing cards the ad can't complete (surfaced as a hint).
 */
export default function CarouselCardsField({ planId, adIndex, creative, onSaved, onPreviewChange, onOpenPreview = null }) {
  const { rawAssets, isLoading: assetsLoading } = useAssets();
  const { openCanvasModal } = useWorkspace();
  const [pickerFor, setPickerFor] = useState(null); // card index being (re)imaged, or null

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "cards",
    currentValue: creative.cards || [],
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("cards", Array.isArray(v) ? v : []),
  });

  const cards = Array.isArray(value) ? value : [];
  // An approved carousel regeneration is landing. Every card's picture is being
  // swapped, so hold each row's skeleton until the new asset ids arrive.
  const { isPending: swapping } = useRegenPulse(
    adIndex,
    "cards",
    cards.map((c) => c?.asset_id || "").join(","),
  );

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

  // Open the canvas on ONE card's image. On "Update creative" the canvas saves a
  // NEW asset and rebinds just that card (card_index on /edit-image); the old
  // asset stays in the library, exactly like the single-image path.
  const editCard = (i, asset) => {
    if (!asset?.url) return;
    openCanvasModal({
      imageUrl: asset.url,
      assetId: asset.id,
      adEdit: { planId, adIndex, cardIndex: i },
    });
  };

  const withImage = cards.filter((c) => c?.asset_id).length;

  // A draft ad switched to a carousel gets its cards from Blot the same way a carousel is redrawn:
  // the regenerate request, a quick question in chat, then an approval card. Nothing changes here.
  const [asked, setAsked] = useState(false);
  const canAskBlot = typeof planId === "string" && adIndex != null && typeof window !== "undefined";
  const askBlot = () => {
    setAsked(true);
    window.dispatchEvent(new CustomEvent("blot:auto-send", {
      detail: { text: regenerateMessage(new Set([IMAGE_KEY]), "carousel"), adIndex },
    }));
  };

  return (
    <>
      <FieldShell
        label="Carousel cards"
        as="div"
        required
        saving={saving}
        updating={swapping}
        error={error}
        hint={
          <span className="flex items-center gap-2">
            <span className="text-slate">{cards.length}/{MAX_CAROUSEL_CARDS}</span>
            <PreviewButton onClick={onOpenPreview} />
          </span>
        }
      >
        <div className="space-y-2.5">
          {cards.map((card, i) => {
            const asset = card.asset_id ? assetById[card.asset_id] : null;
            return (
              <CarouselCardRow
                key={i}
                index={i}
                card={card}
                asset={asset}
                // Card has an image, the asset row just hasn't landed yet — or an
                // approved redraw is on its way in.
                resolving={swapping || (assetsLoading && Boolean(card.asset_id) && !asset)}
                total={cards.length}
                onPickImage={() => setPickerFor(i)}
                onOpenPreview={onOpenPreview ? () => onOpenPreview() : null}
                onEdit={() => editCard(i, asset)}
                onHeadline={(t) => patchCard(i, { headline: t || null })}
                onDescription={(t) => patchCard(i, { description: t || null })}
                onRemove={() => removeCard(i)}
                onMoveUp={() => move(i, -1)}
                onMoveDown={() => move(i, 1)}
              />
            );
          })}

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
            <p className="text-[11px] text-slate">
              Add at least {MIN_CAROUSEL_CARDS} cards with an image to run this carousel
              {canAskBlot ? (
                asked ? ". Blot is asking about the cards in chat." : (
                  <>
                    , or{" "}
                    <button type="button" onClick={askBlot} className="font-medium text-plum hover:underline">
                      have Blot make them
                    </button>
                    .
                  </>
                )
              ) : "."}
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
