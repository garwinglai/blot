"use client";

import { Modal } from "@/components/ui";
import { getHighResUrl } from "./adImageUrl";
import SaveToLibraryButton from "./SaveToLibraryButton";

/**
 * The ad, full size. Passing `footer` puts Modal in its tall layout: the box is
 * capped at 90vh, the body scrolls and the save button stays pinned and
 * reachable — so a 9:16 creative on a short laptop screen never pushes it off.
 */
export default function AdPreviewModal({ creative, isOpen, onClose }) {
  const imageUrl = creative?.imageUrl || creative?.thumbnailUrl;
  const fullImage = imageUrl ? getHighResUrl(imageUrl) : null;
  const headline = creative?.title || creative?.headline;
  const body = creative?.body || creative?.description;
  const cta = creative?.callToActionDisplay;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Ad preview"
      maxWidth="max-w-lg"
      showCloseButton
      footer={<SaveToLibraryButton imageUrl={fullImage} fileName={headline || creative?.name} />}
    >
      {fullImage && (
        // contain + a capped height: show the whole creative whatever its ratio,
        // and never let a tall one eat the entire modal.
        <div className="rounded-xl bg-slate/5 border border-slate/10 overflow-hidden">
          <img
            src={fullImage}
            alt={headline || "Ad creative"}
            className="w-full max-h-[55vh] object-contain"
          />
        </div>
      )}

      {(headline || body || cta) && (
        <div className="mt-4 space-y-2">
          {headline && <p className="text-sm font-medium text-ink">{headline}</p>}
          {body && <p className="text-sm text-slate leading-relaxed whitespace-pre-line">{body}</p>}
          {cta && (
            <span className="inline-block mt-1 px-3 py-1.5 bg-plum/10 text-plum text-xs font-medium rounded-full">
              {cta}
            </span>
          )}
        </div>
      )}
    </Modal>
  );
}
