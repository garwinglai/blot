"use client";

import { useFieldSaver } from "../useFieldSaver";
import { useFieldLock } from "../adFormSource";
import { AD_FIELDS } from "@/lib/ads/meta/liveEditability";
import FieldShell from "./FieldShell";

/** The domain Meta would print on its own, so the placeholder shows the real default. */
function domainOf(url) {
  if (!url) return null;
  try {
    return new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch { return null; }
}

/**
 * The link people READ on the ad, which is not always the link they GO to.
 *
 * ⚠️ IT IS A LABEL, NOT A DESTINATION. Meta prints this and still sends the click to the
 * Destination above — so it cannot be used to point somewhere else, and Meta requires it to
 * honestly describe where the click lands. What it is for is the gap between a destination
 * that works and a destination that reads badly: a real link carrying a path, a product id
 * and four tracking parameters shows up on the ad as a wall of text under the headline, and
 * "yourbrand.com/winter-sale" is the same click without the noise.
 *
 * ⚠️ EMPTY IS THE RIGHT ANSWER ALMOST ALWAYS. Meta already prints the destination's domain,
 * which is both accurate and short, so this field earns its place only when the tidy version
 * is genuinely different. That is why it sits behind the disclosure rather than asking every
 * owner for an answer they do not need to give.
 */
export default function DisplayLinkField({ planId, adIndex, creative, onSaved }) {
  const lock = useFieldLock(AD_FIELDS.DISPLAY_LINK);
  const { value, onChange, commit, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "display_link",
    currentValue: creative.display_link || "",
    onSaved,
  });

  const fallback = domainOf(creative.landing_url);

  return (
    <FieldShell
      label="Display link (optional)"
      info="The web address printed on the ad. The button and the headline still go to the Destination above — this only changes what people read, so it has to describe the same place or Meta rejects the ad."
      saving={saving}
      error={error}
      lock={lock}
    >
      <input
        type="text"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        onBlur={commit}
        placeholder={fallback ? `${fallback} (what Meta shows now)` : "yourbrand.com/offer"}
        className="w-full rounded-md border border-slate/25 bg-card px-3 py-2 text-[12px] text-ink focus:outline-none focus:ring-2 focus:ring-plum/30 disabled:bg-slate/5 disabled:text-ink/70"
      />
    </FieldShell>
  );
}
