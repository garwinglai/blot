"use client";

import { useState } from "react";
import FieldShell from "../CreativesTab/CreativeEditableFields/fields/FieldShell";
import CharCounter from "../CreativesTab/CreativeEditableFields/fields/CharCounter";
import MoreOptionsSection from "../PlanBriefView/v5/PlanContext/MoreOptionsSection";
import { ctaLabel } from "../CreativesTab/PlacementPreviews/ctaLabels";

// Matches AssetField's PRIMARY_SIZE so the tile is the same size it was in the draft.
const PRIMARY_SIZE = 208;

/**
 * The live ad's creative in the SAME FORM the draft editor uses — Format, Asset,
 * Destination, Headline, Primary text, Button, Description — rather than a list of
 * label/value rows.
 *
 * ⚠️ SAME SHAPE, AND HONESTLY NON-EDITABLE, WHICH IS A REAL TENSION AND NOT A DODGE.
 * The draft's fields write into plan_data, where nothing is real until push. Meta does not
 * edit a live creative in place — changing an ad's copy means creating a NEW creative, a
 * different operation with its own consequences (the ad re-enters review, the ad set's
 * learning resets). So the fields keep the draft's exact anatomy and reading order, and
 * every input is readOnly on a muted ground with no focus ring, with one line at the top
 * saying why. Identical chrome that silently swallowed a keystroke would be worse than a
 * different layout; the layout is what makes it recognisable, the ground is what makes it
 * truthful.
 *
 * Char counters stay, because they are still true of the copy that is live: a headline
 * over 40 characters is being truncated on the feed right now, and that is worth seeing.
 */
export default function SetupAdFields({ ad, onReplace }) {
  const c = ad?.creative || {};
  const [enlarged, setEnlarged] = useState(false);
  const url = c.imageUrl || c.thumbnailUrl || null;
  const format = c.videoId ? "Video" : "Single image";

  return (
    <div className="space-y-4">
      <p className="text-[12px] leading-relaxed text-slate">
        This ad is live, so its creative and copy are fixed. Meta replaces an ad rather than
        editing one.{" "}
        {onReplace && (
          <button type="button" onClick={onReplace} className="text-plum underline underline-offset-2 hover:text-plum/80">
            Build a replacement with Blot
          </button>
        )}
      </p>

      <ReadField label="Format">{format}</ReadField>

      <FieldShell label="Asset" as="div">
        {url ? (
          <button
            type="button"
            onClick={() => setEnlarged(true)}
            aria-label="Enlarge asset"
            className="block rounded-lg border border-slate/25 overflow-hidden bg-paper cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-plum/30"
            style={{ width: PRIMARY_SIZE }}
          >
            <img src={url} alt="" className="block w-full h-auto" />
          </button>
        ) : (
          <div
            className="rounded-md border border-dashed border-slate/30 bg-paper flex items-center justify-center text-[11px] text-slate"
            style={{ width: PRIMARY_SIZE, aspectRatio: "1 / 1" }}
          >
            No image on this ad
          </div>
        )}
      </FieldShell>

      <ReadField label="Destination">{c.linkUrl || "Not set"}</ReadField>

      <ReadField label="Headline" hint={<CharCounter field="headline" text={c.title || ""} />}>
        {c.title || "Not set"}
      </ReadField>

      <ReadField
        label="Primary text"
        multiline
        hint={<CharCounter field="primary_text" text={c.body || ""} />}
      >
        {c.body || "Not set"}
      </ReadField>

      <ReadField label="Button">{ctaLabel(c.callToAction) || c.callToActionDisplay || "Not set"}</ReadField>

      {c.description && (
        <MoreOptionsSection label="Description" defaultOpen>
          <ReadField label="Description" hint={<CharCounter field="description" text={c.description} />}>
            {c.description}
          </ReadField>
        </MoreOptionsSection>
      )}

      {enlarged && url && (
        <button
          type="button"
          aria-label="Close"
          onClick={() => setEnlarged(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-8 cursor-zoom-out"
        >
          <img src={url} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        </button>
      )}
    </div>
  );
}

/**
 * A field that looks like the draft's input but cannot be typed into.
 *
 * Same FieldShell header, same border, radius, padding and type scale as the real inputs;
 * the muted ground and absent focus ring are the only difference, which is exactly the
 * amount of difference "you can read this, you cannot change it" needs.
 */
function ReadField({ label, hint, children, multiline = false }) {
  return (
    <FieldShell label={label} hint={hint} as="div">
      <div
        className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/20 bg-slate/5 text-ink ${
          multiline ? "whitespace-pre-wrap leading-relaxed" : "truncate"
        }`}
      >
        {children}
      </div>
    </FieldShell>
  );
}
