"use client";

import { useEffect, useState } from "react";
import FieldShell from "../CreativesTab/CreativeEditableFields/fields/FieldShell";
import CharCounter from "../CreativesTab/CreativeEditableFields/fields/CharCounter";
import MoreOptionsSection from "../SettingsKit/MoreOptionsSection";
import { ctaLabel } from "../CreativesTab/PlacementPreviews/ctaLabels";
import { SelectDrawer } from "../SettingsKit";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import { META_CTAS } from "@/lib/ai/agents/blot/creativePhase/generation/singleAdSchema";
import { adLocks, AD_FIELDS } from "@/lib/ads/meta/liveEditability";
import { editAd } from "./liveWrite";

const PRETTY = (s) => s.split("_").map((w) => w[0] + w.slice(1).toLowerCase()).join(" ");

/**
 * A live ad's creative, in the SAME form the draft editor uses — Format, Asset, Destination,
 * Headline, Primary text, Button, Description.
 *
 * ⚠️ THE COPY IS EDITABLE HERE BECAUSE IT IS EDITABLE IN ADS MANAGER. Meta does not edit a
 * creative, it swaps one: changing a headline builds a fresh creative from the live one and
 * re-points the SAME ad at it, which is why the ad keeps its id, its comments and its
 * reactions. It also goes back into review and restarts the ad set's learning, so a change
 * is confirmed before it is sent and the modal says both.
 *
 * ⚠️ THE FORMAT, THE IDENTITY AND THE PICTURE ARE NOT FIELDS. A single image ad cannot become
 * a video, the Page it posts as is fixed at creation, and a new picture is something Blot
 * MAKES with the owner rather than a box to fill in. The reasons come from
 * lib/ads/meta/liveEditability, the same table the campaign and ad set panes read.
 */
export default function SetupAdFields({ ad, onReplace, onChanged, confirm }) {
  const c = ad?.creative || {};
  const [enlarged, setEnlarged] = useState(false);
  const url = c.imageUrl || c.thumbnailUrl || null;
  const format = c.videoId ? "Video" : "Single image";
  const locks = adLocks(ad);
  const lock = (key) => locks[key] || null;

  const save = (field, label) => (value) => confirm({
    title: `Change this ad's ${label.toLowerCase()}?`,
    summary: "Meta builds a new version of this ad's creative and points the same ad at it, so the ad keeps its id, its comments and its reactions. It goes back into review first.",
    relearns: true,
    run: async () => {
      await editAd(ad.id, { edit: "copy", field, value });
      onChanged?.();
    },
  });

  return (
    <div className="space-y-4">
      <ReadField label="Format" info={lock(AD_FIELDS.FORMAT)}>{format}</ReadField>

      <FieldShell label="Asset" info={lock(AD_FIELDS.ASSET)} as="div">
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
        {onReplace && (
          <button
            type="button"
            onClick={onReplace}
            className="mt-2 text-[12px] text-plum underline underline-offset-2 hover:text-plum/80"
          >
            Build a replacement with Blot
          </button>
        )}
      </FieldShell>

      <LiveTextField
        label="Destination"
        value={c.linkUrl || ""}
        lock={lock(AD_FIELDS.DESTINATION)}
        placeholder="https://"
        info="Where the ad sends people. The headline and the button both go here, so changing it moves both."
        onSave={save("link", "destination")}
      />

      <LiveTextField
        label="Headline"
        value={c.title || ""}
        lock={lock(AD_FIELDS.HEADLINE)}
        field="headline"
        onSave={save("headline", "headline")}
      />

      <LiveTextField
        label="Primary text"
        value={c.body || ""}
        lock={lock(AD_FIELDS.PRIMARY_TEXT)}
        field="primary_text"
        multiline
        onSave={save("primary_text", "primary text")}
      />

      <FieldShell label="Button" info={lock(AD_FIELDS.BUTTON)} as="div">
        <SelectDrawer
          title="Call to action"
          description="The button Meta draws on your ad. Pick the one that matches what the destination actually does — a Shop now on a page with no cart costs you the click and the trust."
          value={c.callToAction || ""}
          options={META_CTAS.map((x) => ({ value: x, label: PRETTY(x) }))}
          display={ctaLabel(c.callToAction) || c.callToActionDisplay || "Not set"}
          disabled={!!lock(AD_FIELDS.BUTTON)}
          onChange={save("cta", "button")}
        />
      </FieldShell>

      <MoreOptionsSection label="Description" defaultOpen={!!c.description}>
        <LiveTextField
          label="Description"
          value={c.description || ""}
          lock={lock(AD_FIELDS.DESCRIPTION)}
          field="description"
          info="A second line Meta shows under the headline on some placements and drops on others. Optional."
          onSave={save("description", "description")}
        />
      </MoreOptionsSection>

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

// Matches AssetField's PRIMARY_SIZE so the tile is the same size it was in the draft.
const PRIMARY_SIZE = 208;

/**
 * One line of live copy: the draft's own input, saved on blur.
 *
 * ⚠️ IT PUTS THE OLD TEXT BACK IF THE SAVE IS REFUSED OR CANCELLED. Every other field on
 * these pages is optimistic because a draft's save cannot fail in a way that matters. This
 * one goes through a confirmation the owner can dismiss, and a field left showing text that
 * is not what the ad says is the worst outcome available here.
 */
function LiveTextField({ label, value, field, lock = null, info, placeholder, multiline = false, onSave }) {
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);

  const commit = () => {
    const next = text.trim();
    if (next === (value || "").trim()) return;
    Promise.resolve(onSave(next)).catch(() => {});
  };

  if (lock) return <ReadField label={label} info={lock}>{value || "Not set"}</ReadField>;

  const shared = {
    value: text,
    placeholder,
    onChange: (e) => setText(e.target.value),
    onBlur: commit,
    maxLength: field ? META_LIMITS[field]?.api_max : undefined,
    className: "w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30",
  };

  return (
    <FieldShell label={label} info={info} hint={field ? <CharCounter field={field} text={text} /> : null}>
      {multiline ? (
        <textarea {...shared} rows={4} className={`${shared.className} leading-relaxed resize-y`} />
      ) : (
        <input
          type="text"
          {...shared}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        />
      )}
    </FieldShell>
  );
}

/** A field that looks like the draft's input but cannot be typed into. */
function ReadField({ label, info, hint, children, multiline = false }) {
  return (
    <FieldShell label={label} info={info} hint={hint} as="div">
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
